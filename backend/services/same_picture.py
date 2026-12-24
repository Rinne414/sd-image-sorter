"""Are two files one picture? Told from the pixels of the program's own small pictures.

CLIP finds what is alike: two pictures of one prompt with other seeds reach 0.99, as a copy saved again does. What may
be suggested to go is only the second file of one picture, so its pixels are compared: 64 by 64 of them, in patches of
four, and the worst patch counts, because a closed eye or another hand is a small place in a picture that is the same
everywhere else.

Measured on 1,294 pictures of a real library (2026-12-24): copies saved again as JPEG 60 to 90 or WebP 80 reach at
most 7.4, the nearest two different pictures start at 11.9, and nothing lies between. A copy at half the size stays
below in the usual case; the few with very fine lines count as another picture and stay.
"""
from __future__ import annotations

import io
import logging
from collections import OrderedDict
from typing import Callable, Dict, List, Optional

import numpy as np
from PIL import Image

logger = logging.getLogger(__name__)

SIDE = 64
PATCH = 4
WORST_PATCH = 9.0
SHAPE = 0.03  # how far apart two aspect ratios of one picture may be
SMALL = 256  # the thumbnail it is read from
_COARSE = 8
_COARSE_APART = 5.0  # mean distance of the 8 by 8 pictures from which on two are not compared closer
_LOOKS_AT_ONCE = 512
_ROWS = 512

ProgressFunction = Callable[[int, int], None]


def look(path: str) -> Optional[np.ndarray]:
    """The picture at 64 by 64; None when it cannot be read."""
    from thumbnail_cache import get_thumbnail

    try:
        data, _modified, _is_cached = get_thumbnail(path, SMALL)
        with Image.open(io.BytesIO(data)) as small:
            pixels = small.convert("RGB").resize((SIDE, SIDE), Image.Resampling.BOX)
        return np.asarray(pixels, dtype=np.uint8)
    except Exception as exc:  # a file that is gone or damaged is the double of nothing
        logger.debug("No look at a picture for the search for doubles: %s", exc)
        return None


def is_same(one: np.ndarray, other: np.ndarray) -> bool:
    """No patch of the two pictures differs by more than saving again does."""
    apart = np.abs(one.astype(np.int16) - other.astype(np.int16)).max(axis=2)
    count = SIDE // PATCH
    return float(apart.reshape(count, PATCH, count, PATCH).mean(axis=(1, 3)).max()) <= WORST_PATCH


def _coarse(picture: np.ndarray) -> np.ndarray:
    size = SIDE // _COARSE
    return picture.reshape(_COARSE, size, _COARSE, size, 3).mean(axis=(1, 3), dtype=np.float32).reshape(-1)


class _Looks:
    """The last few hundred looks; one that was let go is read again from the small picture."""

    def __init__(self, path_of: Callable[[int], str]):
        self._path_of = path_of
        self._kept: "OrderedDict[int, Optional[np.ndarray]]" = OrderedDict()

    def __call__(self, position: int) -> Optional[np.ndarray]:
        if position in self._kept:
            self._kept.move_to_end(position)
            return self._kept[position]
        seen = look(self._path_of(position))
        self._kept[position] = seen
        if len(self._kept) > _LOOKS_AT_ONCE:
            self._kept.popitem(last=False)
        return seen


def groups_of_one_picture(
    ranked: List[Dict],
    is_cancelled: Callable[[], bool],
    on_progress: ProgressFunction,
) -> Optional[List[List[Dict]]]:
    """Files of one picture together, in the order given: the first of each group is the one that stays.

    Every other file of a group was compared with that first one, not with its neighbour. None when cancelled.
    """
    looks = _Looks(lambda position: ranked[position]["path"])
    readable: List[int] = []
    coarse: List[np.ndarray] = []
    for position in range(len(ranked)):
        if is_cancelled():
            return None
        seen = looks(position)
        if seen is not None:
            readable.append(position)
            coarse.append(_coarse(seen))
        if position % 16 == 0:
            on_progress(position, len(ranked))
    if len(readable) < 2:
        return []
    table = np.stack(coarse)
    ratios = np.array([_ratio(ranked[position]) for position in readable], dtype=np.float32)
    squares = np.einsum("ij,ij->i", table, table)
    limit = (_COARSE_APART ** 2) * table.shape[1]
    is_free = np.ones(len(readable), dtype=bool)
    groups: List[List[Dict]] = []
    for start in range(0, len(readable), _ROWS):
        if is_cancelled():
            return None
        block = table[start:start + _ROWS]
        apart = squares[start:start + _ROWS, None] + squares[None, :] - 2.0 * (block @ table.T)
        for offset, row in enumerate(apart):
            first = start + offset
            if not is_free[first]:
                continue
            is_free[first] = False
            near = np.flatnonzero(is_free & (row <= limit) & (np.abs(ratios / ratios[first] - 1.0) <= SHAPE))
            near = near[near > first]
            if not near.size:
                continue
            mine = looks(readable[first])
            same = [other for other in near.tolist() if _are_same(mine, looks(readable[other]))]
            if same:
                is_free[same] = False
                groups.append([ranked[readable[index]] for index in (first, *same)])
    return groups


def _are_same(one: Optional[np.ndarray], other: Optional[np.ndarray]) -> bool:
    return one is not None and other is not None and is_same(one, other)


def _ratio(member: Dict) -> float:
    width, height = member.get("width") or 0, member.get("height") or 0
    return width / height if width and height else 1.0
