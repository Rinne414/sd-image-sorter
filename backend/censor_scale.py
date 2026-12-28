"""One confidence slider for every detector: its middle is each detector's own best limit.

A detector's score only compares with its own scores: 0.24 from one is as good
as 0.5 from another. With one limit for all of them, half of what the careful
ones had found was thrown away. Each detector therefore has the limit that
measured best for it (``docs/MODELS_CONSIDERED.md``), and scores are told on a
scale on which that limit reads 0.5. A detector nobody measured keeps its own
scores.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from math import inf
from pathlib import PurePath
from typing import Any, Dict, List, Mapping, Optional, Sequence

MIDDLE = 0.5


def raw_limit(best: float, strength: float) -> float:
    """The detector's own score that stands at ``strength`` on the slider."""
    if strength <= MIDDLE:
        return best * strength / MIDDLE
    return best + (1.0 - best) * (strength - MIDDLE) / (1.0 - MIDDLE)


def on_slider(best: float, score: float) -> float:
    """Where a detector's own score stands on the slider: undoes :func:`raw_limit`."""
    if score <= best:
        return MIDDLE * score / best
    return MIDDLE + (1.0 - MIDDLE) * (score - best) / (1.0 - best)


@dataclass(frozen=True)
class Scale:
    """The best limit of every class one detector finds, and what the program calls the class."""

    best: Mapping[str, float] = field(default_factory=dict)
    names: Mapping[str, str] = field(default_factory=dict)
    # Whether a class without a limit of its own is reported, at the detector's own scores.
    keeps_others: bool = True

    def limit_of(self, name: str, strength: float) -> float:
        """The detector's own score a class has to reach; no score reaches that of a class never reported."""
        best = self.best.get(name)
        if best is not None:
            return raw_limit(best, strength)
        return strength if self.keeps_others else inf

    def lowest(self, strength: float) -> float:
        """The limit to ask the detector for, so that nothing :meth:`read` keeps is missing."""
        limits = [raw_limit(best, strength) for best in self.best.values()]
        return min([*limits, strength] if self.keeps_others or not limits else limits)

    def read(
        self, detections: Sequence[Dict[str, Any]], strength: float
    ) -> List[Dict[str, Any]]:
        """What lies over ``strength``, with its confidence told on the slider's scale."""
        kept = []
        for detection in detections:
            name = detection["class"]
            score = float(detection["confidence"])
            if score < self.limit_of(name, strength):
                continue
            best = self.best.get(name)
            told = score if best is None else on_slider(best, score)
            kept.append(
                {
                    **detection,
                    "class": self.names.get(name, name),
                    "confidence": round(told, 4),
                }
            )
        return kept


AS_IT_IS = Scale()

NUDENET = Scale({"breasts": 0.25, "pussy": 0.25, "dick": 0.25, "anus": 0.25})
WENAKA = Scale({"pussy": 0.3, "anus": 0.3})
DEEPGHS = Scale({"breasts": 0.238, "pussy": 0.238, "dick": 0.238})
# The two models of anime_pair.py. They also know faces, bellies and clothed parts: never reported.
ANIME_OUTLINE = Scale(
    {"breasts": 0.4, "pussy": 0.15, "dick": 0.35, "anus": 0.2}, keeps_others=False
)
ANIME_AREA = Scale(
    {
        "female breast exposed": 0.3,
        "female genitalia exposed": 0.15,
        "male genitalia exposed": 0.2,
        "anus exposed": 0.15,
        "buttocks exposed": 0.5,
    },
    names={
        "female breast exposed": "breasts",
        "female genitalia exposed": "pussy",
        "male genitalia exposed": "dick",
        "anus exposed": "anus",
        "buttocks exposed": "buttocks",
    },
    keeps_others=False,
)

_BY_ANIME_FILE = {"outline": ANIME_OUTLINE, "area": ANIME_AREA, "censor": DEEPGHS}


def for_file(model_path: Optional[str]) -> Scale:
    """The scale of a detector file, known by its name or by its place among the anime models."""
    if not model_path:
        return AS_IT_IS
    if PurePath(model_path).stem.lower().startswith("wenaka"):
        return WENAKA
    import anime_censor_models

    return _BY_ANIME_FILE.get(anime_censor_models.key_of(model_path) or "", AS_IT_IS)
