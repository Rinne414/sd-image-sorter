"""Masked-training mask storage + generation (Phase 4 mask editor).

LoRA trainers support masked loss: a per-image grayscale mask weights the
loss so the model learns the subject and ignores the background (white =
train, black = ignore). This service owns those masks:

* storage — one PNG (mode L) per gallery image under ``DATA_DIR/masks/``,
  keyed by image id. No mask file simply means "train the whole image"
  (the trainers' own default), so absence is never an error.
* manual editing — the frontend canvas sends a data URL; we decode,
  convert to L and write atomically (tmp + os.replace).
* turned photos — a camera may write beside the pixels how to turn the
  picture. The editor paints over the upright picture; the stored mask lies
  like the file's own pixels, which is what an export compares it with.
* auto generation — BiRefNet, rembg (u2net) or the opt-in Lucida
  subject-matting model. The generated mask is returned to the caller for review; nothing
  is saved until the user says so.

Export-side naming (OneTrainer ``<stem>-masklabel.png`` beside the image,
kohya ``mask/<stem>.png`` conditioning folder) lives in
``dataset_export_service`` next to the rename planner.
"""
import base64
import binascii
import io
import logging
import os
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image

import config
import database as db
from ai_runtime_guard import PRIORITY_BATCH, PRIORITY_INTERACTIVE
from services.dataset_image_geometry import (
    mask_as_stored,
    normalize_mask_orientation,
    normalize_source_orientation,
    normalized_exif_size,
    read_exif_orientation,
)
from utils.file_in_use import replace_once_free

logger = logging.getLogger(__name__)

MASKS_DIR: Path = Path(config.DATA_DIR) / "masks"

# Canvas data URLs for a 4k image land around 1-8 MB; 32 MB is a generous
# ceiling that still stops accidental multi-hundred-MB posts.
MAX_MASK_BYTES = 32 * 1024 * 1024

_DATA_URL_RE = re.compile(r"^data:image/(png|webp|jpeg);base64,(?P<body>[A-Za-z0-9+/=\s]+)$")

VALID_AUTO_METHODS = ("birefnet", "rembg", "lucida")
DEFAULT_AUTO_METHOD = "birefnet"


class MaskError(ValueError):
    """User-facing mask failure (router maps this to HTTP 400)."""


def mask_path(image_id: int) -> Path:
    return MASKS_DIR / f"{int(image_id)}.png"


def has_mask(image_id: int) -> bool:
    try:
        return mask_path(image_id).is_file()
    except OSError:
        return False


def get_mask_file(image_id: int) -> Optional[Path]:
    path = mask_path(image_id)
    return path if path.is_file() else None


def mask_for_the_editor(image_id: int) -> Optional[bytes]:
    """The stored mask as a PNG that lies over the picture as a browser shows it."""
    path = get_mask_file(image_id)
    if path is None:
        return None
    record = (db.get_images_by_ids([int(image_id)]) or {}).get(int(image_id)) or {}
    size, orientation = _size_and_orientation(record)
    if orientation == 1:
        return path.read_bytes()
    with Image.open(path) as stored:
        # Up to v3.11.0 the editor stored it upright: it lies right already.
        if stored.size != size and stored.size == normalized_exif_size(size, orientation):
            return path.read_bytes()
        return _png(normalize_mask_orientation(stored, orientation))


def _size_and_orientation(record: Dict[str, Any]) -> Tuple[Tuple[int, int], int]:
    try:
        with Image.open(str(record.get("path") or "")) as picture:
            return picture.size, read_exif_orientation(picture)
    except (OSError, ValueError):
        return (0, 0), 1


def _png(mask: Image.Image) -> bytes:
    buffer = io.BytesIO()
    mask.save(buffer, format="PNG")
    return buffer.getvalue()


def mask_status(image_ids: List[int]) -> Dict[str, bool]:
    """Which of these images carry a stored mask (JSON-friendly str keys)."""
    out: Dict[str, bool] = {}
    for value in image_ids or []:
        image_id = int(value)
        if image_id > 0:
            out[str(image_id)] = has_mask(image_id)
    return out


def _require_image_record(image_id: int) -> Dict[str, Any]:
    record = (db.get_images_by_ids([int(image_id)]) or {}).get(int(image_id))
    if not record:
        raise LookupError(f"Image {image_id} not found in library")
    return dict(record)


def _decode_mask_data_url(data_url: str) -> Image.Image:
    raw = str(data_url or "").strip()
    if len(raw) > MAX_MASK_BYTES:
        raise MaskError("Mask payload too large (over 32 MB). / 遮罩数据过大（超过 32 MB）。")
    match = _DATA_URL_RE.match(raw)
    if not match:
        raise MaskError(
            "Expected a base64 image data URL (data:image/png;base64,...). "
            "/ 需要 base64 图片 data URL。"
        )
    try:
        payload = base64.b64decode(match.group("body"), validate=False)
    except (binascii.Error, ValueError) as exc:
        raise MaskError(f"Invalid base64 mask payload: {exc}") from exc
    try:
        image = Image.open(io.BytesIO(payload))
        image.load()
    except Exception as exc:
        raise MaskError(f"Mask payload is not a decodable image: {exc}") from exc
    return image


def save_mask_from_data_url(image_id: int, data_url: str) -> Dict[str, Any]:
    """Persist a mask that lies over the upright picture. Grayscale L, atomic write."""
    record = _require_image_record(image_id)
    image = _decode_mask_data_url(data_url)
    _size, orientation = _size_and_orientation(record)
    mask = mask_as_stored(image.convert("L"), orientation)

    MASKS_DIR.mkdir(parents=True, exist_ok=True)
    target = mask_path(image_id)
    tmp = target.with_suffix(".png.tmp")
    mask.save(tmp, format="PNG")
    replace_once_free(tmp, target)
    logger.info("Saved training mask for image %s (%sx%s)", image_id, mask.width, mask.height)
    return {
        "saved": True,
        "image_id": int(image_id),
        "width": mask.width,
        "height": mask.height,
        "filename": record.get("filename"),
    }


def delete_mask(image_id: int) -> bool:
    path = mask_path(image_id)
    if path.is_file():
        path.unlink()
        return True
    return False


def generate_auto_mask(
    image_id: int,
    method: str = DEFAULT_AUTO_METHOD,
    *,
    priority: int = PRIORITY_INTERACTIVE,
) -> Dict[str, Any]:
    """Generate a subject mask WITHOUT saving it — the frontend previews the
    result on the canvas and the user decides whether to keep/edit/save."""
    method = str(method or DEFAULT_AUTO_METHOD).strip().lower()
    if method not in VALID_AUTO_METHODS:
        raise MaskError(
            f"Unknown auto-mask method {method!r}; supported: {', '.join(VALID_AUTO_METHODS)}"
        )
    record = _require_image_record(image_id)
    src_path = str(record.get("path") or "")
    if not src_path or not os.path.exists(src_path):
        raise MaskError(f"Source image missing on disk: {src_path!r}")

    with Image.open(src_path) as source:
        rgb = normalize_source_orientation(source)[0].convert("RGB")

    if method == "birefnet":
        import birefnet_matting

        try:
            mask = birefnet_matting.subject_alpha(rgb, priority=priority)
        except birefnet_matting.CutoutError as exc:
            raise MaskError(str(exc)) from exc
    elif method == "lucida":
        try:
            from lucida_matting import LucidaError, generate_subject_mask

            mask = generate_subject_mask(
                rgb, use_gpu=config.LUCIDA_USE_GPU, priority=priority
            )
        except LucidaError as exc:
            raise MaskError(str(exc)) from exc
    else:
        import rembg_model

        # Keep the u2net weights in the app's data dir, not the user profile.
        os.environ.setdefault("U2NET_HOME", str(rembg_model.model_home()))
        try:
            from rembg import remove  # noqa: PLC0415 - heavy opt-in dependency
        except ImportError as exc:
            raise MaskError(
                "未安装 rembg。请在模型中心准备 rembg（约 170 MB）。"
                " / rembg is not installed. Prepare rembg in Model Center (~170 MB)."
            ) from exc

        # rembg opens its model on the card by itself when ONNX Runtime has one.
        from runtime_env import load_card_libraries

        load_card_libraries()
        result = remove(rgb)
        if result.mode != "RGBA":
            result = result.convert("RGBA")
        mask = result.split()[-1].convert("L")

    from birefnet_matting import is_empty, is_everything

    subject = "none" if is_empty(mask) else "all" if is_everything(mask) else "part"
    data_url = "data:image/png;base64," + base64.b64encode(_png(mask)).decode("ascii")
    return {
        "image_id": int(image_id),
        "method": method,
        "width": mask.width,
        "height": mask.height,
        "subject": subject,
        "data_url": data_url,
        "saved": False,
    }


def generate_and_save_auto_mask(
    image_id: int,
    method: str = DEFAULT_AUTO_METHOD,
    *,
    overwrite: bool = False,
) -> Dict[str, Any]:
    """Generate a subject mask and persist it for training export."""
    if has_mask(image_id) and not overwrite:
        record = _require_image_record(image_id)
        return {
            "image_id": int(image_id),
            "method": str(method or "").strip().lower(),
            "saved": False,
            "skipped": True,
            "reason": "exists",
            "filename": record.get("filename"),
        }
    preview = generate_auto_mask(image_id, method, priority=PRIORITY_BATCH)
    if preview["subject"] == "none":
        # A black mask would take the whole picture out of the training without a word.
        return {
            "image_id": int(image_id),
            "method": preview["method"],
            "saved": False,
            "skipped": False,
            "reason": "no_subject",
        }
    saved = save_mask_from_data_url(image_id, preview["data_url"])
    return {
        **saved,
        "method": preview["method"],
        "skipped": False,
    }


def run_auto_mask_batch(
    image_ids: List[int],
    method: str = DEFAULT_AUTO_METHOD,
    *,
    overwrite: bool = False,
    cancellation_requested=None,
    progress_callback=None,
) -> Dict[str, Any]:
    """Generate+save masks for many gallery images. Skips existing unless overwrite."""
    ids: List[int] = []
    seen = set()
    for value in image_ids or []:
        image_id = int(value)
        if image_id <= 0 or image_id in seen:
            continue
        seen.add(image_id)
        ids.append(image_id)
    if not ids:
        raise MaskError("No gallery image ids were provided. / 没有提供图库图片 ID。")

    saved = 0
    skipped = 0
    without_subject: List[int] = []
    errors: List[Dict[str, Any]] = []
    total = len(ids)
    for index, image_id in enumerate(ids, start=1):
        if cancellation_requested and cancellation_requested():
            break
        try:
            result = generate_and_save_auto_mask(
                image_id,
                method,
                overwrite=overwrite,
            )
            if result.get("skipped"):
                skipped += 1
            elif result.get("reason") == "no_subject":
                without_subject.append(image_id)
            else:
                saved += 1
        except LookupError as exc:
            errors.append({"image_id": image_id, "error": str(exc)})
        except MaskError as exc:
            errors.append({"image_id": image_id, "error": str(exc)})
        if progress_callback:
            progress_callback(
                processed=index,
                total=total,
                saved=saved,
                skipped=skipped,
                errors=len(errors),
                current_image_id=image_id,
            )
    return {
        "method": str(method or "").strip().lower(),
        "overwrite": bool(overwrite),
        "total": total,
        "saved": saved,
        "skipped": skipped,
        "without_subject": without_subject,
        "error_count": len(errors),
        "errors": errors[:20],
        "cancelled": bool(cancellation_requested and cancellation_requested()),
    }
