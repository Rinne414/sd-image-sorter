"""The Model Center card of the model that cuts subjects out of pictures."""

from __future__ import annotations

from typing import Any, Dict

import birefnet_matting as birefnet


def birefnet_card(health: Dict[str, Any]) -> Dict[str, Any]:
    """One file of about 470 MB for "Remove background" and the training masks."""
    ready = bool(health.get("available"))
    megabytes = health.get("download_mb") or birefnet.download_megabytes()
    return {
        "id": birefnet.MODEL_ID,
        "name": birefnet.MODEL_NAME,
        "group": "Training Masks",
        "group_key": "models.group.trainingMasks",
        "available": ready,
        "status": "ready" if ready else "missing",
        "status_label": "Ready" if ready else "Missing",
        "message": health.get("message") or "Not downloaded yet.",
        "message_key": health.get("message_key") or "models.birefnet.missing",
        "path": health.get("model_path") or health.get("expected_path", ""),
        "download_supported": True,
        "recommended": True,
        "note": (
            f"MIT license. Download ~{megabytes} MB, pinned to one commit and checked by SHA-256. "
            "Runs on an NVIDIA graphics card with about 5.5 GB free, else on the processor "
            "(about 40 seconds for a picture)."
        ),
        "setup_steps": [
            f"Click Prepare / Download: one file, about {megabytes} MB. No restart.",
            "Censor Edit > Remove background, and the training masks of the Dataset Maker, use it.",
        ],
        "external_links": [
            {
                "label": "HuggingFace",
                "url": f"https://huggingface.co/{birefnet.MODEL_FILE.repo}",
            },
            {"label": "GitHub", "url": birefnet.LINK},
        ],
    }
