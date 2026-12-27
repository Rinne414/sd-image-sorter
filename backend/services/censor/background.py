"""Background removal: the subject of a picture on nothing, on white or on black.

BiRefNet does it (``birefnet_matting``). SAM 3 did until 2026-12-27: it was
asked for a "foreground subject", words it knows nothing about, and answered
"nothing there" to every picture.
"""

from __future__ import annotations

import base64
import logging
import os
from io import BytesIO
from typing import TYPE_CHECKING, Any, Dict, Optional, Tuple

from fastapi import HTTPException
from PIL import Image, ImageChops

import database as db

from services.censor.sam3_ops import _open_rgb

if TYPE_CHECKING:  # annotation-only; never imported at runtime (no facade cycle)
    from services.censor_service import RemoveBackgroundRequest

logger = logging.getLogger("services.censor_service")

# The model looks at 1024 x 1024 pixels: a larger mask says hardly more, and all
# the masks of one picture share the limit of a save.
_MASK_EDGE = 1536

_FILLS = {"white": (255, 255, 255, 255), "black": (0, 0, 0, 255)}

# What the model said about the last picture. Trying another edge or background on it
# asks for the same thing again, which takes 40 seconds without a graphics card.
_last: Tuple[Optional[tuple], Optional[Image.Image]] = (None, None)


def _subject_alpha(image: Image.Image, key: tuple) -> Image.Image:
    import birefnet_matting as birefnet

    global _last

    known, alpha = _last
    if alpha is None or known != key:
        alpha = birefnet.subject_alpha(image)
        _last = (key, alpha)
    return alpha


def _on_ground(cut: Image.Image, fill: str) -> Image.Image:
    if fill not in _FILLS:
        return cut
    return Image.alpha_composite(Image.new("RGBA", cut.size, _FILLS[fill]), cut)


class _BackgroundMixin:
    """Background slice of CensorService (assembled in services/censor_service.py)."""

    @classmethod
    def _apply_cutout_operation(
        cls, image: Image.Image, operation: Dict[str, Any]
    ) -> None:
        """The edit step of a large picture: what was done to it before stays on the subject."""
        import birefnet_matting as birefnet

        mask_data = str(operation.get("mask_data") or "").strip()
        if not mask_data:
            raise HTTPException(status_code=400, detail="The cut-out has no mask")
        mask_bytes, _ = cls._decode_operation_mask_header(mask_data)
        with Image.open(BytesIO(mask_bytes)) as source:
            alpha = source.convert("RGBA").getchannel("A")
        alpha = alpha.resize(image.size, Image.Resampling.LANCZOS)
        cut = birefnet.cut_out(image, alpha)
        cut.putalpha(ImageChops.multiply(alpha, image.getchannel("A")))
        image.paste(_on_ground(cut, str(operation.get("fill") or "transparent")))

    def remove_background(self, request: RemoveBackgroundRequest) -> Dict[str, Any]:
        """The picture without its background, as a preview: nothing is saved."""
        import birefnet_matting as birefnet

        image_data = db.get_image_by_id(request.image_id)
        if not image_data:
            raise HTTPException(status_code=404, detail="Image not found")
        image_path = self._resolve_source_image_path(
            image_data["path"],
            image_id=request.image_id,
            action_label="Background removal",
        )
        try:
            image = _open_rgb(image_path, request.upright)
            stat = os.stat(image_path)
            key = (image_path, stat.st_mtime_ns, stat.st_size, request.upright)
            alpha = birefnet.with_strictness(
                _subject_alpha(image, key), request.edge_threshold
            )
        except birefnet.CutoutError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        except OSError as exc:
            logger.error("Background removal failed: %s", exc, exc_info=True)
            raise HTTPException(
                status_code=500, detail="Background removal failed"
            ) from exc

        if birefnet.is_empty(alpha):
            return {
                "status": "no_match",
                "message": "No foreground object detected",
                "preview": None,
            }

        if birefnet.is_everything(alpha):
            return {
                "status": "all_subject",
                "message": "The whole picture counts as the subject",
                "preview": None,
            }

        if request.mask_only:
            alpha.thumbnail((_MASK_EDGE, _MASK_EDGE), Image.Resampling.LANCZOS)
            return {
                "status": "ok",
                "mask": self._encode_mask_image_as_data_url(alpha),
                "preview": None,
                "edge_threshold": request.edge_threshold,
            }

        output = _on_ground(birefnet.cut_out(image, alpha), request.fill_mode)
        buffer = BytesIO()
        output.save(buffer, format="PNG")
        encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
        return {
            "status": "ok",
            "preview": f"data:image/png;base64,{encoded}",
            "fill_mode": request.fill_mode,
            "edge_threshold": request.edge_threshold,
        }
