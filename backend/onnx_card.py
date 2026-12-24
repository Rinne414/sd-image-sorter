"""Whether an ONNX session really runs on the graphics card.

ONNX Runtime names the card's provider whenever its GPU build is installed, and
goes on with the processor, without an error, when the card cannot be started:
no NVIDIA card in the PC (the full Windows install always brings the GPU build),
a driver that does not fit, a card that dropped out. A session opened that way
keeps the settings meant for the card, two threads among them, so whoever opens
one asks here and opens it again for the processor.
"""

from __future__ import annotations

from typing import Any

_CARD_PROVIDERS = frozenset({"CUDAExecutionProvider", "DmlExecutionProvider"})


def is_on_card(session: Any) -> bool:
    return not _CARD_PROVIDERS.isdisjoint(session.get_providers())
