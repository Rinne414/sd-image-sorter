"""SAM3 mask refinement, text segmentation, batch refine.

Methods moved verbatim from services/censor_service.py (decomposition 2026-07) except the manifest lines: all three
methods resolve get_model_health through _svc() at call time. The seam is
patched on the facade module object across the reader suites, so a bare
re-import here would make those patches silently miss. The lazy
from-sam3_refiner imports are patched via sys.modules on the origin module and
move freely; no real weights are ever loaded at import time.
"""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING, Any, Dict, List

import numpy as np
from fastapi import HTTPException
from PIL import Image, ImageOps

import database as db
from ai_runtime_guard import AiRuntimeBusyError
from services.censor import words_for_sam3

if TYPE_CHECKING:  # annotation-only; never imported at runtime (no facade cycle)
    from services.censor_service import BatchMaskRefineRequest, MaskRefineRequest, TextSegmentRequest

logger = logging.getLogger("services.censor_service")


def _svc():
    """Resolve facade-owned seams/constants through services.censor_service at call time.

    Tests patch module attributes on the facade; a from-import here would
    freeze an independent binding those patches silently miss. The lazy import avoids a facade<->mixin load cycle.
    """
    import services.censor_service as censor_service

    return censor_service


def _open_rgb(image_path: str, upright: bool) -> Image.Image:
    """The picture as RGB; `upright` applies its EXIF orientation first (the frame viewers and V4 use)."""
    with Image.open(image_path) as src:
        return (ImageOps.exif_transpose(src) if upright else src).convert("RGB")


def _could_not_run(exc: Exception) -> str:
    """What the user reads when SAM 3 failed. It must never look like "nothing found"."""
    cause = (str(exc).strip() or type(exc).__name__).splitlines()[0][:240]
    return (
        f"SAM 3 没能处理这张图，所以什么都没有遮上：{cause}"
        f" / SAM 3 could not work on this picture, so nothing was covered: {cause}"
    )


class _Sam3Mixin:
    """SAM3 slice of CensorService (assembled in services/censor_service.py)."""

    def refine_mask(self, request: MaskRefineRequest) -> Dict[str, Any]:
        """Refine a bounding box into a pixel-precise segmentation mask using SAM3."""
        try:
            from sam3_refiner import get_sam3_refiner
        except Exception:
            raise HTTPException(
                status_code=503,
                detail="SAM3 module unavailable"
            )

        sam3_status = _svc().get_model_health()["censor"]["sam3"]
        if not sam3_status["available"]:
            raise HTTPException(
                status_code=503,
                detail=sam3_status["message"]
            )

        image_data = db.get_image_by_id(request.image_id)
        if not image_data:
            raise HTTPException(status_code=404, detail="Image not found")

        image_path = self._resolve_source_image_path(
            image_data["path"],
            image_id=request.image_id,
            action_label="SAM3 mask refinement",
        )

        try:
            image = _open_rgb(image_path, request.upright)
            refiner = get_sam3_refiner()
            mask = refiner.refine_box(
                image,
                request.box,
                text_prompt=request.text_prompt,
                confidence_threshold=request.sam3_confidence,
            )

            if mask is None:
                return {
                    "status": "fallback",
                    "message": "SAM3 could not refine this box. Using bounding box.",
                    "mask": None,
                    "box": request.box,
                }

            return {
                "status": "ok",
                **self._build_mask_payload(Image.fromarray(mask * 255, mode="L")),
                "box": request.box,
            }
        except AiRuntimeBusyError:
            raise
        except Exception as exc:
            logger.exception("SAM3 box refinement failed")
            raise HTTPException(status_code=503, detail=_could_not_run(exc)) from exc

    def segment_text(self, request: TextSegmentRequest) -> Dict[str, Any]:
        """Everything the typed words name, as one mask. Commas part several things."""
        try:
            from sam3_refiner import get_sam3_refiner
        except Exception:
            raise HTTPException(
                status_code=503,
                detail="SAM3 module unavailable"
            )

        sam3_status = _svc().get_model_health()["censor"]["sam3"]
        if not sam3_status["available"]:
            raise HTTPException(
                status_code=503,
                detail=sam3_status["message"]
            )

        image_data = db.get_image_by_id(request.image_id)
        if not image_data:
            raise HTTPException(status_code=404, detail="Image not found")

        image_path = self._resolve_source_image_path(
            image_data["path"],
            image_id=request.image_id,
            action_label="Text segmentation",
        )
        try:
            words = words_for_sam3.read(request.text_prompt)
        except words_for_sam3.UnknownWord as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        try:
            image = _open_rgb(image_path, request.upright)
            refiner = get_sam3_refiner()
            masks = [
                refiner.segment_by_text(
                    image,
                    word.asked,
                    presence_threshold=request.presence_threshold,
                )
                for word in words
            ]
            searched = [
                {**word._asdict(), "is_found": mask is not None}
                for word, mask in zip(words, masks)
            ]
            found = [mask for mask in masks if mask is not None]
            if not found:
                return {
                    "status": "no_match",
                    "message": f"No regions matched text prompt: '{request.text_prompt}'",
                    "mask": None,
                    "searched": searched,
                }

            together = np.maximum.reduce(found)
            return {
                "status": "ok",
                **self._build_mask_payload(Image.fromarray(together * 255, mode="L")),
                "text_prompt": request.text_prompt,
                "searched": searched,
            }
        except AiRuntimeBusyError:
            raise
        except Exception as exc:
            logger.exception("SAM3 text segmentation failed")
            raise HTTPException(status_code=503, detail=_could_not_run(exc)) from exc

    def batch_refine_mask(self, request: "BatchMaskRefineRequest") -> Dict[str, Any]:
        """Run SAM3 mask refinement on multiple images/boxes sequentially."""
        try:
            from sam3_refiner import get_sam3_refiner
        except Exception:
            raise HTTPException(
                status_code=503,
                detail="SAM3 module unavailable"
            )

        sam3_status = _svc().get_model_health()["censor"]["sam3"]
        if not sam3_status["available"]:
            raise HTTPException(
                status_code=503,
                detail=sam3_status["message"]
            )

        results: List[Dict[str, Any]] = []
        errors: List[Dict[str, Any]] = []
        refiner = None

        for idx, item in enumerate(request.items):
            try:
                image_data = db.get_image_by_id(item.image_id)
                if not image_data:
                    errors.append({"index": idx, "image_id": item.image_id, "error": "Image not found"})
                    continue

                image_path = self._resolve_source_image_path(
                    image_data["path"],
                    image_id=item.image_id,
                    action_label="SAM3 batch refinement",
                )
                image = _open_rgb(image_path, item.upright or request.upright)

                if refiner is None:
                    refiner = get_sam3_refiner()

                # Per-item confidence wins; otherwise the batch-level slider
                # value gates how confident SAM3 must be before a box is
                # accepted as a refined mask (low-confidence -> "fallback").
                item_confidence = (
                    item.sam3_confidence
                    if item.sam3_confidence is not None
                    else request.sam3_confidence
                )
                mask = refiner.refine_box(
                    image,
                    item.box,
                    text_prompt=item.text_prompt,
                    confidence_threshold=item_confidence,
                )

                if mask is None:
                    results.append({
                        "index": idx,
                        "image_id": item.image_id,
                        "status": "fallback",
                        "message": "SAM3 could not refine this box. Using bounding box.",
                        "mask": None,
                        "box": item.box,
                    })
                else:
                    results.append({
                        "index": idx,
                        "image_id": item.image_id,
                        "status": "ok",
                        **self._build_mask_payload(Image.fromarray(mask * 255, mode="L")),
                        "box": item.box,
                    })
            except Exception as exc:
                logger.warning("Batch SAM3 refinement failed for item %d (image %d): %s", idx, item.image_id, exc)
                errors.append({"index": idx, "image_id": item.image_id, "error": _could_not_run(exc)})
            finally:
                if (idx + 1) % 4 == 0:
                    import gc as _gc
                    _gc.collect()
                    try:
                        import torch as _torch
                        if _torch.cuda.is_available():
                            _torch.cuda.empty_cache()
                    except Exception:
                        pass

        refined = sum(1 for r in results if r.get("status") == "ok")
        return {
            "status": "ok",
            "total": len(request.items),
            "completed": len(results),
            # `completed` = boxes that ran (ok + fallback). Split it out so the UI
            # doesn't report SAM3-could-not-refine fallbacks as real refinements.
            "refined": refined,
            "fallback": len(results) - refined,
            "failed": len(errors),
            "results": results,
            "errors": errors,
        }
