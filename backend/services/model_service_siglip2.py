"""The Model Center card of the optional model that looks at the pictures for a search."""

from __future__ import annotations

from typing import Any, Dict

import siglip2


def siglip2_card(health: Dict[str, Any]) -> Dict[str, Any]:
    """About 660 MB, no extra Python packages; the pictures are looked at in the background."""
    ready = bool(health.get("available"))
    megabytes = health.get("download_mb") or siglip2.download_megabytes()
    return {
        "id": siglip2.MODEL_ID,
        "name": f"{siglip2.MODEL_NAME} (optional)",
        "name_key": "models.siglip2.name",
        "group": "Search",
        "group_key": "models.group.search",
        "available": ready,
        "status": "ready" if ready else "missing",
        "status_label": "Ready" if ready else "Missing",
        "message": health.get("message") or "Not downloaded yet.",
        "message_key": health.get("message_key") or "models.siglip2.missing",
        "path": health.get("model_path") or health.get("expected_path", ""),
        "download_supported": True,
        "external_links": [
            {"label": "Model", "url": siglip2.LINK},
        ],
        "note": (
            f"License {siglip2.LICENSE} (Google, SigLIP 2 base). Download ~{megabytes} MB, pinned "
            "to one commit and checked by SHA-256. Runs on an NVIDIA graphics card, else on the processor."
        ),
        "setup_steps": [
            f"Click Prepare / Download: three files, about {megabytes} MB in total. No restart.",
            "The program then looks at every picture once, in the background: about an hour for "
            "10,000 pictures on the processor. It waits while anything else runs and can be paused.",
            "Type everyday words into the Gallery's search box, in any language. The closest pictures "
            "stand under the exact results.",
        ],
    }
