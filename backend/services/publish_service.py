"""Publish-set workbench backend (v3.5.0 Tier 1 — Pixiv set publishing).

The workbench flow is: pick images in the gallery -> order them -> pair each
with its censored variant -> export a sequentially named, platform-ready set.

Two service entry points back it:

- ``find_censor_pairs``: for each library image, locate the censored variant
  produced by the censor editor's ``{stem}{suffix}.{ext}`` convention. The
  original's own directory is probed first (censor output usually lands next
  to the source), then the library is searched by exact filename.
- ``export_set``: copy the ordered set into a validated output folder as
  ``{prefix}{NN}.{ext}`` (Pixiv-style 01/02/03 naming) or under a name the
  Censor page gave it, choosing original or censored per item, plus an
  optional ``caption.txt``.

Safety rules: when a caller asks for the censored variant and none can be
resolved, that item FAILS — we never silently substitute the uncensored
original into a set headed for a public platform. Generation info (prompt,
model, seed in PNG text chunks, EXIF and XMP) is removed by default, with the
Censor page's own strip/minimal logic; "keep" exports the file unchanged.

The Censor page hands its results over explicitly: it renders them into a
staging folder (``create_staging_folder``) and sends each file's path as
``censored_path``, so nothing depends on guessing by file name.
"""
from __future__ import annotations

import io
import logging
import os
import re
import shutil
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

from PIL import Image, ImageOps

from services.output_registry import remember_saved_output
from services.replaced_files import Leftover, put_in_place
from services.watermark_service import TextWatermarkConfig, WatermarkServiceError, apply_text_watermark
from utils.atomic_staging import discard_staging_file
from utils.unique_names import numbered_filename

logger = logging.getLogger(__name__)

DEFAULT_CENSOR_SUFFIX = "_censored"
CENSOR_PAIR_EXTENSIONS = (".png", ".jpg", ".jpeg", ".webp")
MIN_PAD_WIDTH = 1
MAX_PAD_WIDTH = 4
CAPTION_FILENAME = "caption.txt"
_DB_BATCH = 900
METADATA_OPTIONS = ("strip", "keep", "minimal")
DEFAULT_METADATA_OPTION = "strip"
STAGING_DIRNAME = "publish-staging"
_STAGING_SESSION_NAME = re.compile(r"\d{8}-\d{6}-[0-9a-f]{8}")
_OUTPUT_FORMATS = {".png": "png", ".jpg": "jpg", ".jpeg": "jpg", ".webp": "webp"}
# The preview of a watermark: drawn on a picture of at most this side, shown at most that large.
_PREVIEW_WORK_SIDE = 2048
_PREVIEW_SIDE = 1024
_PREVIEW_GROUND = (24, 24, 27)

# Same encoder choices as the watermark export: re-encoding a publish copy
# must not cost visible quality (WebP stays lossless, JPEG keeps full chroma).
_ENCODER_OPTIONS = {
    "png": ("PNG", {}),
    "jpg": ("JPEG", {"quality": 95, "subsampling": 0}),
    "webp": ("WEBP", {"lossless": True}),
}
_METADATA_KWARGS = {
    "png": ("pnginfo", "dpi", "icc_profile"),
    "jpg": ("exif", "icc_profile", "dpi"),
    "webp": ("exif", "icc_profile"),
}


def normalize_metadata_option(option: Optional[str]) -> str:
    """Return strip / keep / minimal; anything else is a caller error."""
    normalized = str(option or DEFAULT_METADATA_OPTION).strip().lower()
    if normalized not in METADATA_OPTIONS:
        raise ValueError(f"Unsupported metadata option {option!r}; use strip, keep or minimal")
    return normalized


def _staging_root() -> Path:
    from config import get_data_dir

    return Path(get_data_dir()) / STAGING_DIRNAME


def create_staging_folder() -> Dict[str, str]:
    """Make a fresh folder for the Censor page to render its results into.

    Earlier sessions are removed first: a hand-over is only read by the one
    export that follows it, and each censored copy is a full-size image.
    """
    root = _staging_root()
    root.mkdir(parents=True, exist_ok=True)
    for child in root.iterdir():
        if child.is_dir() and _STAGING_SESSION_NAME.fullmatch(child.name):
            shutil.rmtree(child, ignore_errors=True)
    session = root / f"{time.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:8]}"
    session.mkdir()
    return {"folder": str(session)}


def sanitize_censor_suffix(suffix: Optional[str]) -> str:
    """Keep the suffix filesystem-safe; mirror the censor editor's charset."""
    cleaned = re.sub(r"[^A-Za-z0-9_\-]", "", str(suffix or "").strip())
    return cleaned or DEFAULT_CENSOR_SUFFIX


def _fetch_image_rows(image_ids: List[int]) -> Dict[int, Dict[str, Any]]:
    import database as db

    rows: Dict[int, Dict[str, Any]] = {}
    if not image_ids:
        return rows
    with db.get_db() as conn:
        for start in range(0, len(image_ids), _DB_BATCH):
            batch = image_ids[start:start + _DB_BATCH]
            placeholders = ",".join("?" * len(batch))
            for row in conn.execute(
                f"""
                SELECT id, path, filename, width, height, file_size
                FROM images WHERE id IN ({placeholders})
                """,
                batch,
            ).fetchall():
                rows[int(row[0])] = {
                    "id": int(row[0]),
                    "path": row[1],
                    "filename": row[2],
                    "width": row[3],
                    "height": row[4],
                    "file_size": row[5],
                }
    return rows


def _censored_candidates(filename: str, suffix: str) -> List[str]:
    stem = Path(filename or "").stem
    if not stem:
        return []
    return [f"{stem}{suffix}{ext}" for ext in CENSOR_PAIR_EXTENSIONS]


def _probe_same_directory(original_path: str, candidates: List[str]) -> Optional[str]:
    """Look for a censored sibling next to the original file."""
    try:
        directory = Path(original_path).parent
    except (TypeError, ValueError):
        return None
    for name in candidates:
        candidate = directory / name
        try:
            if candidate.is_file():
                return str(candidate)
        except OSError:
            continue
    return None


def _probe_library(conn, candidates: List[str], exclude_id: int) -> Optional[str]:
    """Find an indexed censored variant anywhere in the library (newest wins)."""
    if not candidates:
        return None
    placeholders = ",".join("?" * len(candidates))
    rows = conn.execute(
        f"""
        SELECT path FROM images
        WHERE filename IN ({placeholders}) AND id != ?
        ORDER BY id DESC
        """,
        [*candidates, exclude_id],
    ).fetchall()
    for row in rows:
        path = row[0]
        try:
            if path and os.path.isfile(path):
                return str(path)
        except OSError:
            continue
    return None


def _resolve_censored_path(conn, row: Dict[str, Any], suffix: str) -> Optional[Dict[str, str]]:
    candidates = _censored_candidates(row.get("filename") or "", suffix)
    if not candidates:
        return None
    disk_hit = _probe_same_directory(row.get("path") or "", candidates)
    if disk_hit:
        return {"path": disk_hit, "source": "disk"}
    library_hit = _probe_library(conn, candidates, int(row["id"]))
    if library_hit:
        return {"path": library_hit, "source": "library"}
    return None


def find_censor_pairs(image_ids: List[int], censor_suffix: Optional[str] = None) -> Dict[str, Any]:
    """Resolve censored variants for the given library images (input order kept)."""
    import database as db

    suffix = sanitize_censor_suffix(censor_suffix)
    ordered_ids: List[int] = []
    seen = set()
    for raw_id in image_ids or []:
        image_id = int(raw_id)
        if image_id not in seen:
            seen.add(image_id)
            ordered_ids.append(image_id)

    rows = _fetch_image_rows(ordered_ids)
    pairs: List[Dict[str, Any]] = []
    found_count = 0
    with db.get_db() as conn:
        for image_id in ordered_ids:
            row = rows.get(image_id)
            if row is None:
                pairs.append({"image_id": image_id, "missing": True, "found": False})
                continue
            entry: Dict[str, Any] = {
                "image_id": image_id,
                "missing": False,
                "filename": row["filename"],
                "path": row["path"],
                "width": row["width"],
                "height": row["height"],
                "file_size": row["file_size"],
                "found": False,
                "censored_path": None,
                "censored_filename": None,
                "censored_source": None,
            }
            resolved = _resolve_censored_path(conn, row, suffix)
            if resolved:
                entry["found"] = True
                entry["censored_path"] = resolved["path"]
                entry["censored_filename"] = Path(resolved["path"]).name
                entry["censored_source"] = resolved["source"]
                found_count += 1
            pairs.append(entry)

    return {
        "pairs": pairs,
        "total": len(ordered_ids),
        "found_count": found_count,
        "censor_suffix": suffix,
    }


def _validated_output_folder(output_folder: str) -> Path:
    """Validate the export folder; blank means the built-in output/publish."""
    import config
    from utils.path_validation import validate_folder_path

    folder = str(output_folder or "").strip() or str(config.default_output_folder("publish"))
    is_valid, error = validate_folder_path(folder, allow_create=True)
    if not is_valid:
        raise ValueError(error or "Invalid output folder")
    return Path(folder).resolve()


def _explicit_censored_source(censored_path: str) -> Dict[str, Any]:
    from utils.path_validation import validate_file_path

    is_valid, error = validate_file_path(
        censored_path, allowed_extensions=set(_OUTPUT_FORMATS)
    )
    if not is_valid or not os.path.isfile(censored_path):
        raise FileNotFoundError(
            f"打码版文件不见了 / The censored file is gone ({error or censored_path})"
        )
    return {"path": str(censored_path), "used_censored": True}


def _resolve_export_source(conn, row: Dict[str, Any], use_censored: bool,
                           suffix: str, censored_path: Optional[str] = None) -> Dict[str, Any]:
    """Pick the file to copy. Censored-requested-but-missing is a hard error."""
    if use_censored and censored_path:
        return _explicit_censored_source(censored_path)
    if use_censored:
        resolved = _resolve_censored_path(conn, row, suffix)
        if resolved is None:
            raise FileNotFoundError(
                f"未找到打码版 / No censored variant ({Path(row['filename']).stem}{suffix}.*) found"
            )
        return {"path": resolved["path"], "used_censored": True}
    source = row.get("path") or ""
    if not source or not os.path.isfile(source):
        raise FileNotFoundError("原图文件已不在磁盘上 / Original file is missing on disk")
    return {"path": source, "used_censored": False}


def _output_name(item: Dict[str, Any], prefix: str, number: int, pad: int, extension: str) -> str:
    """The Censor page's name when one was sent, else the numbered name."""
    from utils.path_validation import sanitize_filename

    explicit = str(item.get("output_name") or "").strip()
    if explicit:
        stem = Path(sanitize_filename(explicit)).stem.strip()
        if stem:
            return f"{stem}{extension}"
    return f"{prefix}{number:0{pad}d}{extension}"


def _next_free_number(target: Path, prefix: str) -> int:
    """The number after the highest one in use behind this prefix."""
    lead = prefix.lower()
    stems = (path.stem.lower() for path in target.iterdir())
    numbers = [stem[len(lead):] for stem in stems if stem.startswith(lead)]
    return max((int(number) for number in numbers if number.isascii() and number.isdigit()), default=0) + 1


def _pick_metadata_kwargs(save_kwargs: Dict[str, object], output_format: str) -> Dict[str, object]:
    allowed = _METADATA_KWARGS[output_format]
    return {key: value for key, value in save_kwargs.items() if key in allowed}


def _write_export_copy(
    source_path: str,
    destination: Path,
    *,
    image_id: int,
    metadata_option: str,
    watermark: Optional[TextWatermarkConfig],
) -> List[str]:
    """Write one publish copy and return what it could not carry over.

    Only an unwatermarked "keep" copies the bytes (staged, so a copy cut short
    never leaves a partial file or damages the one it replaces).

    Everything else is re-encoded through the Censor page's own metadata
    handling: ``_strip_all_metadata`` rebuilds the raster without any info,
    and ``_prepare_metadata_for_save`` decides what "keep" / "minimal" carry
    over from the library original.
    """
    watermark_on = watermark is not None and watermark.enabled
    if metadata_option == "keep" and not watermark_on:
        from image_manager import _copy_file_atomically

        _copy_file_atomically(source_path, str(destination))
        return []

    from services.censor.output_io import _normalize_censor_source, _save_pillow_image_atomically
    from services.censor_service import CensorService
    from services.image_metadata_writer import prepare_image_for_save

    output_format = _OUTPUT_FORMATS.get(destination.suffix.lower())
    if output_format is None:
        raise WatermarkServiceError(f"Unsupported image type {destination.suffix!r}")
    with Image.open(source_path) as opened:
        if getattr(opened, "is_animated", False):
            raise WatermarkServiceError(
                "这是动图，清除生成信息或加水印会丢掉动画；要原样导出请选「保留原始生成信息」"
                " / Animated image: removing generation info or adding a watermark would drop"
                " the animation. Choose 'Keep original metadata' to export it unchanged."
            )
        opened.load()
        image = ImageOps.exif_transpose(opened)
        image.info = dict(image.info)

    if watermark_on:
        image = apply_text_watermark(image, watermark)

    censor = CensorService()
    warnings: List[str] = []
    if metadata_option == "keep":
        save_kwargs = censor._prepare_metadata_for_save(
            image, image_id, "keep", output_format, warnings=warnings, is_upright=True
        )
    else:
        image = censor._strip_all_metadata(_normalize_censor_source(image))
        save_kwargs = (
            censor._prepare_metadata_for_save(
                image, image_id, "minimal", output_format, warnings=warnings
            )
            if metadata_option == "minimal"
            else {}
        )

    pil_format, encoder_options = _ENCODER_OPTIONS[output_format]
    image = prepare_image_for_save(image, pil_format, warnings)
    _save_pillow_image_atomically(
        image,
        str(destination),
        pil_format,
        {**encoder_options, **_pick_metadata_kwargs(save_kwargs, output_format)},
    )
    return list(dict.fromkeys(warnings))


def watermark_preview(
    item: Dict[str, Any],
    watermark: TextWatermarkConfig,
    censor_suffix: Optional[str] = None,
) -> bytes:
    """One picture of the set as the export would mark it: a JPEG for the window, no file is written."""
    import database as db

    row = _fetch_image_rows([int(item["image_id"])]).get(int(item["image_id"]))
    if row is None:
        raise FileNotFoundError("Image not found in library")
    with db.get_db() as conn:
        source = _resolve_export_source(
            conn, row, bool(item.get("use_censored")), sanitize_censor_suffix(censor_suffix),
            censored_path=item.get("censored_path"),
        )
    with Image.open(source["path"]) as opened:
        opened.load()
        picture = ImageOps.exif_transpose(opened).convert("RGBA")
    # The size of the text goes by the picture, so a smaller picture shows the same.
    picture.thumbnail((_PREVIEW_WORK_SIDE, _PREVIEW_WORK_SIDE), Image.Resampling.LANCZOS)
    marked = apply_text_watermark(picture, watermark)
    marked.thumbnail((_PREVIEW_SIDE, _PREVIEW_SIDE), Image.Resampling.LANCZOS)
    flat = Image.new("RGB", marked.size, _PREVIEW_GROUND)
    flat.paste(marked, mask=marked.getchannel("A"))
    written = io.BytesIO()
    flat.save(written, format="JPEG", quality=90)
    return written.getvalue()


def _file_key(path: Any) -> str:
    return os.path.normcase(os.path.realpath(str(path)))


def _write_caption(target: Path, text: str, overwrite: bool) -> str:
    """Write the caption and return its file name; other words that are already there stay."""
    first = target / CAPTION_FILENAME
    number = 1
    path = first
    while path.exists():
        if path.read_text(encoding="utf-8", errors="replace") == text:
            return path.name
        if overwrite:
            break
        number += 1
        path = target / numbered_filename(first.stem, first.suffix, number)
    staged = _staged_beside(path)
    try:
        # newline: text mode would emit \r\n on Windows, making the bytes platform-dependent.
        staged.write_text(text, encoding="utf-8", newline="\n")
        put_in_place(staged, path)
    finally:
        discard_staging_file(staged)
    return path.name


def _staged_beside(target: Path) -> Path:
    return target.with_name(f".{uuid.uuid4().hex[:12]}{target.suffix}")


def _old_file_note(left: Leftover) -> str:
    return f"换掉的旧文件还在，叫 {left.path.name} / The replaced file is still there as {left.path.name}."


def export_set(
    items: List[Dict[str, Any]],
    output_folder: str,
    name_prefix: str = "",
    start_index: int = 1,
    pad_width: int = 2,
    caption_text: str = "",
    censor_suffix: Optional[str] = None,
    overwrite: bool = False,
    watermark: Optional[TextWatermarkConfig] = None,
    metadata_option: Optional[str] = DEFAULT_METADATA_OPTION,
) -> Dict[str, Any]:
    """Copy the ordered set into ``output_folder`` with sequential names.

    Numbering is positional (position + start_index) so a failed item keeps
    every later item's number stable across a fix-and-retry.
    """
    import database as db
    from services.dataset_export.earlier_export import names_in_a_library
    from utils.path_validation import sanitize_filename

    metadata = normalize_metadata_option(metadata_option)
    suffix = sanitize_censor_suffix(censor_suffix)
    target = _validated_output_folder(output_folder)
    os.makedirs(target, exist_ok=True)

    raw_prefix = str(name_prefix or "").strip()
    # sanitize_filename falls back to "unnamed" on empty input — an empty
    # prefix is a valid choice here (plain 01.png / 02.png sets).
    prefix = sanitize_filename(raw_prefix).strip() if raw_prefix else ""
    pad = max(MIN_PAD_WIDTH, min(MAX_PAD_WIDTH, int(pad_width)))
    first_number = max(0, int(start_index))

    ordered_ids = [int(item.get("image_id") or 0) for item in items or []]
    rows = _fetch_image_rows(ordered_ids)

    exported: List[Dict[str, Any]] = []
    skipped_existing: List[Dict[str, Any]] = []
    # "Open folder" selects the first written file, else the first skipped one.
    exported_reveal_path: Optional[str] = None
    reveal_path: Optional[str] = None
    errors: List[Dict[str, Any]] = []
    used_names: set = set()
    own_files = {_file_key(row["path"]) for row in rows.values() if row["path"]}
    own_files.update(_file_key(item["censored_path"]) for item in items or [] if item.get("censored_path"))

    with db.get_db() as conn:
        for position, item in enumerate(items or []):
            image_id = int(item.get("image_id") or 0)
            number = first_number + position
            row = rows.get(image_id)
            if row is None:
                errors.append({"image_id": image_id, "error": "Image not found in library"})
                continue
            try:
                source = _resolve_export_source(
                    conn, row, bool(item.get("use_censored")), suffix,
                    censored_path=item.get("censored_path"),
                )
            except FileNotFoundError as exc:
                errors.append({"image_id": image_id, "error": str(exc)})
                continue

            extension = Path(source["path"]).suffix.lower() or ".png"
            output_name = _output_name(item, prefix, number, pad, extension)
            if output_name.lower() in used_names:
                errors.append({
                    "image_id": image_id,
                    "error": f"这一组里文件名重复 / Duplicate file name in this set: {output_name}",
                })
                continue
            used_names.add(output_name.lower())
            destination = target / output_name
            if destination.exists() and not overwrite:
                skipped_existing.append({"image_id": image_id, "output_name": output_name})
                remember_saved_output(str(destination))
                reveal_path = reveal_path or str(destination)
                continue
            if _file_key(destination) in own_files or _file_key(destination) == _file_key(source["path"]):
                errors.append({
                    "image_id": image_id,
                    "error": f"{output_name} 是这一组里的原图，不能覆盖；请换一个文件夹或名字前缀"
                             f" / {output_name} is an original of this set and cannot be overwritten."
                             " Choose another folder or name prefix.",
                })
                continue
            # Under a name of its own first: a copy that fails leaves the file it would replace.
            staged = _staged_beside(destination)
            try:
                item_warnings = _write_export_copy(
                    source["path"],
                    staged,
                    image_id=image_id,
                    metadata_option=metadata,
                    watermark=watermark,
                )
                # A picture of the library is only replaced when the Recycle Bin takes it.
                is_in_library = destination.is_file() and names_in_a_library(target, [destination])
                left = put_in_place(staged, destination, must_keep=bool(is_in_library))
                if left is not None:
                    item_warnings = [*item_warnings, _old_file_note(left)]
            except Exception as exc:  # noqa: BLE001 - one bad picture must not hide what became of the others
                logger.warning("Publish export copy failed for %s: %s", source["path"], exc)
                errors.append({"image_id": image_id, "error": f"Copy failed: {exc}"})
                continue
            finally:
                discard_staging_file(staged)
            exported.append({
                "index": number,
                "output_name": output_name,
                "image_id": image_id,
                "used_censored": source["used_censored"],
                "source_path": source["path"],
                "metadata": metadata,
                "warnings": item_warnings,
            })
            remember_saved_output(str(destination))
            if not exported_reveal_path:
                exported_reveal_path = str(destination)

    caption_file: Optional[str] = None
    caption = str(caption_text or "").strip()
    if caption:
        try:
            caption_file = _write_caption(target, caption + "\n", overwrite)
        except OSError as exc:
            logger.warning("Publish caption write failed: %s", exc)
            errors.append({"image_id": None, "error": f"caption.txt write failed: {exc}"})

    return {
        "success": not errors,
        "exported": exported,
        "skipped_existing": skipped_existing,
        "next_free_index": _next_free_number(target, prefix) if skipped_existing else None,
        "errors": errors,
        "caption_file": caption_file,
        "output_folder": str(target),
        "reveal_path": exported_reveal_path or reveal_path,
        "metadata_option": metadata,
    }
