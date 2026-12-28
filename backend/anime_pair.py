"""The anime pair: one model draws the parts, the other boxes the whole area around them.

Each finds parts the other misses, so together they leave out far less than
either (numbers in ``docs/MODELS_CONSIDERED.md``). What both found is told
once. The area model takes both breasts in one box; where the Wenaka model is
on the computer too, its outlines take the place of such boxes. It only draws
what one of the pair found: on its own it covers too many harmless pictures.
"""

from __future__ import annotations

import logging
from typing import Any, Callable, Dict, List, Optional, Sequence

import numpy as np
from PIL import Image, ImageDraw

from ai_runtime_guard import PRIORITY_NORMAL

logger = logging.getLogger(__name__)

FAMILIES = ("breasts", "pussy", "dick", "anus", "buttocks")

# Where Wenaka may draw, on the slider's scale; what it draws has to be found by the pair as well.
DRAWING_STRENGTH = 0.25
# Two regions belong together when they share this much of the smaller one.
MEETS = 0.3
# A box gives way to outlines that take up this share of it; smaller ones would leave skin open.
DRAWN_SHARE = 0.4
# One box takes both breasts: their outlines have to reach across it, or only one of them is drawn.
ACROSS = 0.8
# A region is told once: it lies this far inside a larger one, or the two are nearly the same.
INSIDE = 0.85
SAME = 0.5
# Regions are compared on a drawing of the picture with this long side.
CANVAS_SIDE = 512

Region = Dict[str, Any]


def _scale_to_canvas(size: Sequence[int]) -> float:
    return CANVAS_SIDE / max(1, *size)


def _drawn(region: Region, size: Sequence[int], as_box: bool = False) -> np.ndarray:
    """The region as a mask on the small canvas; never empty."""
    scale = _scale_to_canvas(size)
    canvas = Image.new("1", [max(1, round(side * scale)) for side in size])
    pen = ImageDraw.Draw(canvas)
    polygon = region.get("polygon") or []
    if len(polygon) >= 3 and not as_box:
        pen.polygon([(x * scale, y * scale) for x, y in polygon], fill=1, outline=1)
    else:
        x1, y1, x2, y2 = (value * scale for value in region["box"])
        pen.rectangle((x1, y1, max(x1, x2 - 1), max(y1, y2 - 1)), fill=1)
    return np.asarray(canvas)


def _of_same_family(region: Region, others: Sequence[Region]) -> List[Region]:
    return [other for other in others if other["class"] == region["class"]]


def _meet(one: np.ndarray, other: np.ndarray) -> bool:
    smaller = max(1, min(one.sum(), other.sum()))
    return (one & other).sum() / smaller >= MEETS


def _reaches_across(inside: np.ndarray, box: np.ndarray) -> bool:
    """Whether what lies inside a box goes from one side of it to the other, both ways."""
    return all(
        np.ptp(np.flatnonzero(inside.any(axis))) + 1
        >= ACROSS * np.count_nonzero(box.any(axis))
        for axis in (0, 1)
    )


def _is_told_by(smaller: np.ndarray, larger: np.ndarray) -> bool:
    shared = (smaller & larger).sum()
    return (
        shared >= INSIDE * smaller.sum()
        or shared >= SAME * (smaller | larger).sum()
    )


def merge(
    outlines: Sequence[Region],
    areas: Sequence[Region],
    drawings: Sequence[Region],
    size: Sequence[int],
) -> List[Region]:
    """One list out of the three models' regions, each place told once."""
    found = [*outlines, *areas]
    confirmed = []
    for drawing in drawings:
        place = _drawn(drawing, size, as_box=True)
        sure = [
            region["confidence"]
            for region in _of_same_family(drawing, found)
            if _meet(place, _drawn(region, size, as_box=True))
        ]
        if sure:
            # The pair found it, so the pair says how sure it is.
            confirmed.append({**drawing, "confidence": max(sure)})
    drawn = [region for region in [*outlines, *confirmed] if region.get("polygon")]

    def is_drawn_enough(area: Region) -> bool:
        box = _drawn(area, size)
        inside = np.zeros_like(box)
        for region in _of_same_family(area, drawn):
            inside |= _drawn(region, size, as_box=True) & box
        if inside.sum() < DRAWN_SHARE * box.sum():
            return False
        return area["class"] != "breasts" or _reaches_across(inside, box)

    regions = [
        *outlines,
        *confirmed,
        *(area for area in areas if not is_drawn_enough(area)),
    ]
    kept: List[Region] = []
    masks: List[np.ndarray] = []
    # From the largest down, so what is compared with is always the larger one.
    sized = [(_drawn(region, size), region) for region in regions]
    for mask, region in sorted(sized, key=lambda pair: -int(pair[0].sum())):
        if any(
            other["class"] == region["class"] and _is_told_by(mask, other_mask)
            for other, other_mask in zip(kept, masks)
        ):
            continue
        kept.append(region)
        masks.append(mask)
    return sorted(kept, key=lambda region: -region["confidence"])


class AnimePair:
    """Both models behind the methods of one ``CensorDetector``."""

    def __init__(
        self,
        outline: Any,
        area: Any,
        open_drawer: Callable[[], Optional[Any]] = lambda: None,
    ):
        self._outline = outline
        self._area = area
        self._open_drawer = open_drawer
        self._drawer: Optional[Any] = None
        self._is_drawer_broken = False
        self.classes = list(FAMILIES)
        self.supports_masks = True

    @property
    def model_path(self) -> str:
        return self._outline.model_path

    @property
    def session(self) -> Any:
        return self._outline.session if self._area.session is not None else None

    @property
    def runtime(self) -> Any:
        return self._outline.runtime

    def load(self) -> None:
        self._outline.load()
        self._area.load()

    def _draw(self, image: Image.Image, priority: int) -> List[Region]:
        """Wenaka's outlines, or nothing when it is not here, does not open or fails on this picture."""
        if self._drawer is None and not self._is_drawer_broken:
            try:
                self._drawer = self._open_drawer()
            except Exception as exc:
                self._is_drawer_broken = True
                logger.warning("The model for the outlines did not open: %s", exc)
        if self._drawer is None:
            return []
        try:
            return self._drawer.detect_from_image(
                image, DRAWING_STRENGTH, priority=priority
            )
        except Exception as exc:
            # What the pair found is covered all the same, with a box where an outline is missing.
            logger.warning("The model for the outlines failed on a picture: %s", exc)
            return []

    def detect(
        self,
        image_path: str,
        conf_threshold: float = 0.5,
        priority: int = PRIORITY_NORMAL,
    ) -> List[Region]:
        with Image.open(image_path) as source:
            image = source.convert("RGB")
        return self.detect_from_image(image, conf_threshold, priority)

    def detect_from_image(
        self,
        image: Image.Image,
        conf_threshold: float = 0.5,
        priority: int = PRIORITY_NORMAL,
    ) -> List[Region]:
        outlines = self._outline.detect_from_image(
            image, conf_threshold, priority=priority
        )
        areas = self._area.detect_from_image(image, conf_threshold, priority=priority)
        if not outlines and not areas:
            return []
        return merge(outlines, areas, self._draw(image, priority), image.size)
