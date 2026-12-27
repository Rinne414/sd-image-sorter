"""Pure planning / path-safety helpers for the dataset export service.

Functions moved verbatim from services/dataset_export_service.py
(decomposition 2026-07) except the one
manifested line: _plan_single_rename resolves render_stem through _svc() at
call time because the pin suite patches it on the facade module object
(tests/test_dataset_export_pins.py monkeypatch.setattr(des, "render_stem",
...)); a bare re-import here would make that patch silently miss. NamingError
and resolve_collision are origin-imported (the same objects the facade
re-exports; no test patches them on the facade), so the except clause still
catches the class a patched facade render_stem raises. The ``database``
module singleton is patched on its origin object (des.db.update_image_path)
and moves freely.

[SAFETY] _resolve_dataset_image_path rejects missing paths, directories, and
non-image extensions (returns None -> a per-row error, never a crash).
[SAFETY] _reconcile_moved_image_path surfaces DB failures as error strings so
the caller can roll the moved file back — the library never silently points
at a non-existent path.
"""

from __future__ import annotations

import logging
import os
import re
from collections.abc import Mapping
from pathlib import Path
from typing import Any, Dict, Iterable, Iterator, List, Optional, Tuple

from fastapi import HTTPException

import database as db
from config import ALLOWED_IMAGE_EXTENSIONS
from services.dataset_export.models import DatasetExportRequest, DatasetReadinessScanToken
from services.dataset_export.v4_options import nl_twin_path
from services.dataset_naming import NamingError, is_name_taken, name_keys, resolve_collision
from services.dataset_session_service import (
    count_scan_manifest_paths,
    iter_scan_manifest_paths,
)
from utils.path_validation import normalize_user_path
from utils.unique_names import first_free_path

logger = logging.getLogger("services.dataset_export_service")


def _svc():
    """Resolve facade-patched seams through services.dataset_export_service at call time.

    The pin suite patches ``render_stem`` on the facade module object; a
    ``from`` import here would freeze an independent binding that patch
    silently misses. The lazy import avoids
    a facade<->submodule load cycle.
    """
    import services.dataset_export_service as dataset_export_service

    return dataset_export_service


def _requested_item_count(request: DatasetExportRequest) -> int:
    total = len(list(_iter_unique_image_ids(request.image_ids or []))) + len(request.image_paths or [])
    for source in request.dataset_scan_tokens or []:
        token = _scan_source_token(source)
        if not token:
            continue
        exclude_paths = _scan_source_exclude_paths(source)
        try:
            total += count_scan_manifest_paths(token, exclude_paths)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    return total


def _scan_source_token(source: object) -> str:
    if isinstance(source, DatasetReadinessScanToken):
        return source.scan_token
    if isinstance(source, Mapping):
        return str(source.get("scan_token") or source.get("token") or "")
    raise TypeError(f"Dataset scan source must be an object, received {type(source).__name__}")


def _scan_source_exclude_paths(source: object) -> List[str]:
    if isinstance(source, DatasetReadinessScanToken):
        return list(source.exclude_paths)
    if isinstance(source, Mapping):
        raw_paths = source.get("exclude_paths") or []
        return [str(path) for path in raw_paths if str(path)]
    raise TypeError(f"Dataset scan source must be an object, received {type(source).__name__}")


def _iter_chunks(values: Iterable[Any], chunk_size: int) -> Iterator[List[Any]]:
    chunk: List[Any] = []
    for value in values or []:
        chunk.append(value)
        if len(chunk) >= chunk_size:
            yield chunk
            chunk = []
    if chunk:
        yield chunk


def _move_file_to_trash(path: str) -> None:
    """Recycle-bin seam (tests patch services.image_service.move_file_to_trash).

    Resolved lazily through the facade module so the patch lands and so the
    dataset-export package keeps no load-time dependency on the image service.
    """
    import services.image_service as image_service

    image_service.move_file_to_trash(path)


def _iter_unique_image_ids(values: Iterable[Any]) -> Iterator[int]:
    seen: set[int] = set()
    for raw in values or []:
        try:
            image_id = int(raw)
        except (TypeError, ValueError):
            continue
        if image_id <= 0 or image_id in seen:
            continue
        seen.add(image_id)
        yield image_id


def _resolve_dataset_image_path(raw_path: Any) -> Optional[str]:
    if not raw_path:
        return None
    try:
        resolved = Path(normalize_user_path(str(raw_path))).resolve()
    except (OSError, ValueError):
        return None
    if not resolved.exists() or not resolved.is_file():
        return None
    if resolved.suffix.lower() not in ALLOWED_IMAGE_EXTENSIONS:
        return None
    return str(resolved)


def _reconcile_moved_image_path(
    image_id: int,
    src_image_path: str,
    dst_image_path: str,
) -> Optional[str]:
    """Update the indexed library row after a move export.

    Returns ``None`` on success, or an error message string on failure.
    The caller is responsible for rolling the file back to ``src_image_path``
    when a failure is returned, so the DB and disk never diverge silently.

    This replaces the old ``except Exception: pass`` around
    ``db.update_image_path`` which silently left the gallery pointing at
    the pre-move path (Debt-03 for the dataset export path).
    """
    try:
        db.update_image_path(int(image_id), str(dst_image_path))
    except Exception as exc:  # noqa: BLE001 - we surface every DB failure
        logger.warning(
            "dataset-export: DB path update failed for image %s after move %s -> %s: %s",
            image_id, src_image_path, dst_image_path, exc,
        )
        return str(exc)
    # Best-effort: drop any stale caption/derived sidecars that were
    # keyed against the old location. We intentionally do not fail the
    # export if this cleanup misses something — the primary contract is
    # the DB row pointing at the new path.
    #
    # This cannot tell an app-generated caption from one the user wrote by
    # hand, so it goes to the Recycle Bin like every other user-facing delete
    # in this app rather than being unlinked permanently.
    try:
        old_sidecar = Path(src_image_path).with_suffix(".txt")
        if old_sidecar.exists() and str(old_sidecar) != str(
            Path(dst_image_path).with_suffix(".txt")
        ):
            _move_file_to_trash(str(old_sidecar))
    except Exception as exc:  # noqa: BLE001 - trash failures must never delete
        # Never fall back to a permanent delete, and never stay silent about
        # the leftover: the file is still where the user left it.
        logger.warning(
            "dataset-export: could not move the stale caption %s to the Recycle Bin "
            "after moving image %s; it was left in place: %s",
            Path(src_image_path).with_suffix(".txt"), image_id, exc,
        )
    return None


def _dataset_sidecar_extension(content_mode: str) -> str:
    return ".json" if str(content_mode or "").strip().lower() == "json" else ".txt"


def _iter_requested_scan_paths(request: DatasetExportRequest) -> Iterator[str]:
    for source in request.dataset_scan_tokens or []:
        token = _scan_source_token(source)
        if not token:
            continue
        exclude_paths = {
            str(path)
            for path in _scan_source_exclude_paths(source)
            if str(path)
        }
        try:
            for path in iter_scan_manifest_paths(token):
                if str(path) not in exclude_paths:
                    yield str(path)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc


def _allocate_sidecar_path(
    target_folder: Path,
    stem: str,
    caption_extension: str,
    *,
    overwrite_policy: str,
    used_paths: set[str],
) -> Tuple[Optional[Path], Optional[str]]:
    base = target_folder / f"{stem}{caption_extension}"
    if overwrite_policy == "overwrite":
        used_paths.update(name_keys(base.resolve()))
        return base, None
    if overwrite_policy == "skip" and (base.exists() or is_name_taken(base.resolve(), used_paths)):
        return None, "existing"
    try:
        candidate = first_free_path(
            target_folder,
            stem,
            caption_extension,
            taken=lambda path: is_name_taken(path.resolve(), used_paths),
        )
    except FileExistsError:
        return None, "too_many_collisions"
    used_paths.update(name_keys(candidate.resolve()))
    return candidate, None


def _row_captions(caption_path: Path, with_nl_twin: bool) -> List[Path]:
    return [caption_path, nl_twin_path(caption_path)] if with_nl_twin else [caption_path]


def _is_same_place(first: Path, second: Path) -> bool:
    """The same name in the same folder, however the folder is spelled."""
    if os.path.normcase(first.name) != os.path.normcase(second.name):
        return False
    return os.path.normcase(os.path.realpath(first.parent)) == os.path.normcase(os.path.realpath(second.parent))


def _place_it_has(record: Dict[str, Any], folder: Path, stem: str, ext: str) -> Optional[Path]:
    """Where the picture lies, when that is a name this export would give it: ``stem`` or ``stem_2``."""
    source = Path(str(record.get("path") or ""))
    named = re.fullmatch(rf"{re.escape(stem)}(_\d+)?{re.escape(ext)}", source.name, re.IGNORECASE)
    place = folder / source.name
    return place if named and _is_same_place(source, place) and place.is_file() else None


def _stays_in_place(originals: Any, source: str, target: Optional[Path]) -> bool:
    """A picture that already lies there, moved by an earlier export or by this one: only its text is written."""
    if originals is None or target is None or not _is_same_place(Path(source), target):
        return False
    return originals.leaves(target)


def _plan_single_pair(
    record: Dict[str, Any],
    *,
    output_folder: Path,
    pattern: str,
    trigger: str,
    overwrite_policy: str,
    caption_extension: str,
    index: int,
    used_image_paths: set[str],
    used_caption_paths: set[str],
    with_nl_twin: bool = False,
    originals: Any = None,
) -> Tuple[Optional[Path], Optional[Path], Optional[str]]:
    """One free name for a picture and its captions together.

    A caption's name can be taken while the picture's is free: a caption the
    user kept in the folder, or ``same.png`` beside ``same.jpg``. The picture
    then takes the next number as well, so the pair stays a pair. Under "skip"
    an existing ``_nl`` twin stays in place, so only the caption counts there.

    ``originals`` (``FolderOriginals``): the user's own pictures there keep
    their names, and one that was moved there stays where it is.
    """
    image_filename = record.get("filename") or os.path.basename(record.get("path") or "")
    ext = os.path.splitext(image_filename)[1] or ".png"
    try:
        stem = _svc().render_stem(
            pattern,
            image_filename=image_filename,
            index=index,
            trigger=trigger,
            generator=str(record.get("generator") or ""),
        )
    except NamingError as exc:
        return None, None, f"naming_error: {exc}"

    place = _place_it_has(record, output_folder, stem, ext) if originals and overwrite_policy != "skip" else None
    if place is not None:
        beside = place.with_suffix(caption_extension)
        leaves = originals.leaves(place)
        if not leaves and overwrite_policy == "overwrite":
            return place, beside, None  # a copy onto itself: the caller refuses it
        captions = _row_captions(beside, with_nl_twin)
        if leaves and not any(is_name_taken(path, used_caption_paths) for path in captions):
            used_image_paths.update(name_keys(place))
            for path in captions:
                used_caption_paths.update(name_keys(path))
            return place, beside, None

    kept_captions = originals.captions if originals else frozenset()
    while True:
        image_path = resolve_collision(
            output_folder,
            stem,
            ext,
            used_paths=used_image_paths,
            overwrite_policy=overwrite_policy,
        )
        if image_path is None:
            return None, None, "existing" if overwrite_policy == "skip" else "too_many_collisions"
        caption_path = output_folder / f"{image_path.stem}{caption_extension}"
        captions = _row_captions(caption_path, with_nl_twin and overwrite_policy != "skip")
        claimed = any(
            is_name_taken(path, used_caption_paths) or is_name_taken(path, kept_captions) for path in captions
        )
        kept_on_disk = overwrite_policy != "overwrite" and any(os.path.lexists(path) for path in captions)
        if not claimed and not kept_on_disk:
            for path in captions:
                used_caption_paths.update(name_keys(path))
            return image_path, caption_path, None
        if overwrite_policy == "skip":
            used_image_paths.difference_update(name_keys(image_path))
            return None, None, "caption_destination_collision" if claimed else "existing"


def _plan_mask_destination(
    mode: str,
    exported_image_path: Path,
    output_folder: Optional[Path],
) -> tuple[Optional[Path], Optional[str]]:
    """Plan the trainer-specific mask path without writing directories."""
    stem = exported_image_path.stem
    if mode == "onetrainer":
        return exported_image_path.parent / f"{stem}-masklabel.png", None
    if mode == "kohya":
        base = output_folder if output_folder is not None else exported_image_path.parent
        return base / "mask" / f"{stem}.png", None
    if output_folder is None:
        return None, "Anima loss masks require a folder export destination"
    try:
        relative_parent = exported_image_path.parent.relative_to(output_folder)
    except ValueError:
        return None, (
            "Anima loss mask destination escaped the export folder: "
            f"destination={exported_image_path}"
        )
    return (
        output_folder / "mask" / relative_parent / f"{stem}_mask.png",
        None,
    )


def _plan_single_training_pair(
    record: Dict[str, Any],
    *,
    output_folder: Path,
    pattern: str,
    trigger: str,
    overwrite_policy: str,
    caption_extension: str,
    mask_export_mode: str,
    index: int,
    used_image_paths: set[str],
    used_caption_paths: set[str],
    used_mask_paths: set[str],
    with_nl_twin: bool = False,
    originals: Any = None,
) -> Tuple[Optional[Path], Optional[Path], Optional[str]]:
    """Plan one image/caption/mask stem under a shared collision policy."""
    while True:
        image_path, caption_path, pair_error = _plan_single_pair(
            record,
            output_folder=output_folder,
            pattern=pattern,
            trigger=trigger,
            overwrite_policy=overwrite_policy,
            caption_extension=caption_extension,
            index=index,
            used_image_paths=used_image_paths,
            used_caption_paths=used_caption_paths,
            with_nl_twin=with_nl_twin,
            originals=originals,
        )
        if pair_error is not None or image_path is None or caption_path is None:
            return image_path, caption_path, pair_error
        if mask_export_mode == "none":
            return image_path, caption_path, None

        mask_path, mask_error = _plan_mask_destination(
            mask_export_mode,
            image_path,
            output_folder,
        )
        if mask_error is not None or mask_path is None:
            return None, None, mask_error or "Mask destination is missing"
        mask_key = os.path.normcase(str(mask_path.resolve(strict=False)))
        mask_exists = os.path.lexists(mask_path)
        mask_conflicts = mask_key in used_mask_paths or (
            mask_exists and overwrite_policy != "overwrite"
        )
        if not mask_conflicts:
            used_mask_paths.add(mask_key)
            return image_path, caption_path, None
        if overwrite_policy == "overwrite":
            used_mask_paths.add(mask_key)
            return image_path, caption_path, None
        if overwrite_policy == "skip":
            return None, None, "mask_destination_collision"

        for path in _row_captions(caption_path, with_nl_twin):
            used_caption_paths.difference_update(name_keys(path))


def _paths_share_file_identity(source: Path, target: Path) -> bool:
    """Return whether two paths resolve to the same file or filesystem identity."""
    try:
        if source.exists() and os.path.lexists(target):
            return os.path.samefile(source, target)
        source_key = os.path.normcase(str(source.resolve(strict=False)))
        target_key = os.path.normcase(str(target.resolve(strict=False)))
    except OSError as exc:
        raise ValueError(
            "Dataset transform could not compare source and destination safely: "
            f"source={source}, destination={target}, error={exc}"
        ) from exc
    return source_key == target_key


def _plan_single_rename(
    record: Dict[str, Any],
    *,
    output_folder: Path,
    pattern: str,
    trigger: str,
    overwrite_policy: str,
    caption_extension: str,
    index: int,
    used_image_paths: set[str],
) -> Tuple[Optional[Path], Optional[Path], Optional[str]]:
    """Compatibility wrapper for callers that plan one isolated pair."""
    return _plan_single_pair(
        record,
        output_folder=output_folder,
        pattern=pattern,
        trigger=trigger,
        overwrite_policy=overwrite_policy,
        caption_extension=caption_extension,
        index=index,
        used_image_paths=used_image_paths,
        used_caption_paths=set(),
    )


def _plan_beside_image_sidecar(
    record: Dict[str, Any],
    *,
    caption_extension: str,
    overwrite_policy: str,
    used_caption_paths: set[str],
) -> Tuple[Optional[Path], Optional[str]]:
    src_image_path = str(record.get("path") or "").strip()
    if not src_image_path:
        return None, "missing_source_path"
    src = Path(src_image_path)
    if not src.exists() or not src.is_file():
        return None, "source_missing"
    if not src.parent.is_dir():
        return None, "source_folder_missing"
    caption_path, skip_reason = _allocate_sidecar_path(
        src.parent,
        src.stem,
        caption_extension,
        overwrite_policy=overwrite_policy,
        used_paths=used_caption_paths,
    )
    if caption_path is not None and caption_path.stem != src.stem:
        used_caption_paths.difference_update(name_keys(caption_path.resolve()))
        return None, "unpaired_sidecar"
    return caption_path, skip_reason


def _output_mode(request: Any) -> str:
    return str(getattr(request, "output_mode", "folder") or "folder").strip().lower()
