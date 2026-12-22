"""Never trust one answer of the graphics card where a wrong one leaves a picture uncovered.

ONNX Runtime 1.21 can hand back spoiled numbers without an error: the same
picture through the same detector gave whole blocks of wrong scores in 3 of
about 600 runs, once in 11 of 60 (2026-12-22). The session settings that cause
it are gone (CensorDetector.load), but nothing would tell if it came back. A
second run costs a tenth of a second; when the two differ, the processor decides.
"""

from __future__ import annotations

import logging
from typing import Any, Callable, List, Sequence

import numpy as np

logger = logging.getLogger(__name__)

# Two good runs are equal down to rounding; spoiled ones are far apart.
_TOLERANCE = 0.02


def _agree(first: Sequence[np.ndarray], second: Sequence[np.ndarray]) -> bool:
    return len(first) == len(second) and all(
        a.shape == b.shape and np.allclose(a, b, rtol=_TOLERANCE, atol=_TOLERANCE)
        for a, b in zip(first, second)
    )


class CheckedSession:
    """An ONNX session on the graphics card whose answers are run twice and compared."""

    def __init__(self, session: Any, open_on_processor: Callable[[], Any]):
        self._session = session
        self._open_on_processor = open_on_processor
        self._on_processor: Any = None

    def __getattr__(self, name: str) -> Any:
        return getattr(self._session, name)

    def run(self, output_names: Any, feeds: dict, *args: Any) -> List[np.ndarray]:
        first = self._session.run(output_names, feeds, *args)
        if _agree(first, self._session.run(output_names, feeds, *args)):
            return first
        logger.warning(
            "The graphics card gave two different answers for one picture (its memory may be full). "
            "Running it on the processor."
        )
        if self._on_processor is None:
            self._on_processor = self._open_on_processor()
        return self._on_processor.run(output_names, feeds, *args)
