"""How much each picture looks like a typed text, or like another picture.

The optional SigLIP 2 model (``siglip2``) turns the text into a vector; the
pictures' own vectors lie in ``image_style_vectors`` (``services.sight_index``
puts them there). How well a text fits is only comparable between pictures: the
likeness itself says little, how far it lies above the library's average says
which pictures show it.
"""

from __future__ import annotations

import logging
import threading
from typing import Dict, Optional, Tuple

import numpy as np
from PIL import Image

import database as db
import siglip2
from ai_runtime_guard import PRIORITY_INTERACTIVE
from db_style_vectors import STYLE_VECTOR_DTYPE, vector_signature
from library_context import current_library_sql
from utils.source_paths import resolve_existing_indexed_image_path

logger = logging.getLogger(__name__)

_Vectors = Tuple[np.ndarray, np.ndarray]

# The likeness of two pictures, put on the scale of the similarity index (CLIP),
# so that one threshold and one percentage mean the same whoever looked. Fitted
# on the pairs of 881 real pictures: half of them lie under 0.75 here and under
# 0.71 there, 99 of 100 under 0.86 and 0.85; the same picture is 1 in both.
_STEEPER = 1.15

# Is somebody on the picture? The model does not understand "no": "no humans" fits
# pictures of people better than empty ones. So what a picture looks like most among
# things without people is held against what it looks like most among people.
# Measured on 737 tagged pictures, 37 of them empty: _NOBODY lets 97 of 100 empty
# ones through and 4 of 1,000 others.
_PEOPLE = ("a person", "a girl", "a man standing", "anime character")
_NO_PEOPLE = (
    "scenery without people",
    "a still life",
    "an animal",
    "an object",
    "a building",
    "a pattern",
)
_NOBODY = -0.015
# So far above _NOBODY nobody doubts it: every tenth empty picture.
_PLAINLY = 0.04
_kept: Optional[Tuple[tuple, _Vectors]] = None
_lock = threading.Lock()


def look(text: str) -> Optional[Dict[int, float]]:
    """Picture -> how much more than the library's average it looks like ``text``.

    Counted in standard deviations, for the pictures of the open library the
    model has looked at. None when there is nothing to go by: no model, no
    vectors, a text that is no words, or a model that failed (the search then
    answers from tags and prompts alone).
    """
    found = _fit(text)
    return None if found is None else dict(zip(found[0].tolist(), above_average(found[1]).tolist()))


def fitting(text: str) -> Optional[_Vectors]:
    """The library's pictures and how well each fits ``text``, the best first; None as with ``look``."""
    found = _fit(text)
    return None if found is None else _best_first(*found)


def _fit(text: str) -> Optional[_Vectors]:
    if not text.strip() or not siglip2.is_installed():
        return None
    try:
        ids, vectors = _library_vectors()
        wanted = siglip2.look_for(text) if len(ids) else None
    except Exception:  # noqa: BLE001 - the words alone are an answer too
        logger.warning("Could not look at the pictures for a search", exc_info=True)
        return None
    return None if wanted is None else (ids, vectors @ wanted)


def nobody() -> Optional[Dict[int, float]]:
    """Picture -> how plainly nobody is on it, 0 to 1; below 0 somebody is. None as with ``look``."""
    if not siglip2.is_installed():
        return None
    try:
        ids, vectors = _library_vectors()
        if not len(ids):
            return None
        people, empty = (
            np.max([vectors @ siglip2.look_for(text) for text in texts], axis=0)
            for texts in (_PEOPLE, _NO_PEOPLE)
        )
    except Exception:  # noqa: BLE001 - tags and prompts are an answer too
        logger.warning("Could not look for pictures without people", exc_info=True)
        return None
    plainly = np.minimum((empty - people - _NOBODY) / _PLAINLY, 1.0)
    return dict(zip(ids.tolist(), plainly.tolist()))


def alike(image_id: int) -> Optional[_Vectors]:
    """The library's other pictures and how alike each is to this one (at most 1), the most alike first.

    None when there is nothing to go by: no model, or no other picture it has
    seen. A picture it has not seen itself is looked at now, and not written down:
    that stays the job's work (``services.sight_index``).
    """
    if not siglip2.is_installed():
        return None
    ids, vectors = _library_vectors()
    others = ids != image_id
    if not others.any():
        return None
    own = vectors[~others][0] if not others.all() else _look_at(image_id)
    if own is None:
        return None
    return _best_first(ids[others], _on_index_scale(vectors[others] @ own))


def alike_outside(picture: Image.Image) -> Optional[_Vectors]:
    """The library's pictures and how alike each is to one that is not in it, as ``alike`` gives them."""
    if not siglip2.is_installed():
        return None
    ids, vectors = _library_vectors()
    if not len(ids):
        return None
    return _best_first(ids, _on_index_scale(vectors @ _vector_of(picture)))


def _on_index_scale(likeness: np.ndarray) -> np.ndarray:
    return np.minimum(1 - _STEEPER * (1 - likeness), 1.0)


def _best_first(ids: np.ndarray, likeness: np.ndarray) -> _Vectors:
    order = np.argsort(-likeness, kind="stable")
    return ids[order], likeness[order]


def pictures_seen(image_id: Optional[int] = None) -> int:
    """How many pictures of the open library the model has seen; 0 when ``image_id`` is given and not among them."""
    if not siglip2.is_installed():
        return 0
    ids, _vectors = _library_vectors()
    return len(ids) if image_id is None or image_id in ids else 0


def _look_at(image_id: int) -> Optional[np.ndarray]:
    """The vector of one picture, None when its file does not open."""
    with db.get_db() as conn:
        row = conn.execute(
            "SELECT path FROM images WHERE id = ?", (image_id,)
        ).fetchone()
    path = row and resolve_existing_indexed_image_path(
        row[0] or "", backend_file=__file__
    )
    if not path:
        return None
    try:
        with Image.open(path) as opened:
            picture = opened.convert("RGB")
    except OSError:
        logger.warning("Could not open picture %s to look at it", image_id)
        return None
    return _vector_of(picture)


def _vector_of(picture: Image.Image) -> np.ndarray:
    ((vector, _artist),) = (
        siglip2.picture_encoder.extract_style_vectors_and_identifications(
            [("", siglip2.picture_input(picture.convert("RGB")))], priority=PRIORITY_INTERACTIVE
        )
    )
    return vector


def above_average(values: np.ndarray) -> np.ndarray:
    """``values`` as standard deviations above their mean; all 0 when they are all the same."""
    spread = float(values.std())
    return (values - values.mean()) / spread if spread > 1e-9 else np.zeros(len(values))


def _library_vectors() -> _Vectors:
    """The open library's picture ids and their vectors, read again only when a vector changed."""
    global _kept
    in_library, library = current_library_sql("i.library_id")
    with _lock, db.get_db() as conn:
        signature = vector_signature(
            conn.cursor(), space=siglip2.SPACE, model_version=siglip2.MODEL_VERSION
        )
        key = (db.DATABASE_PATH, library, signature)
        if _kept is None or _kept[0] != key:
            rows = conn.execute(
                "SELECT v.image_id, v.vector FROM image_style_vectors v "
                "JOIN images i ON i.id = v.image_id "
                f"WHERE v.space = ? AND v.model_version = ? AND {in_library} "
                "ORDER BY v.image_id",
                (siglip2.SPACE, siglip2.MODEL_VERSION, *library),
            ).fetchall()
            ids = np.array([row[0] for row in rows], dtype=np.int64)
            # 77 MB for 25,000 pictures. Kept in half precision they would take half
            # of it, and every search 0.1 s more.
            vectors = np.empty((len(ids), siglip2.DIM), dtype=np.float32)
            for at, (_id, packed) in enumerate(rows):
                vectors[at] = np.frombuffer(packed, dtype=STYLE_VECTOR_DTYPE)
            _kept = (key, (ids, vectors))
        return _kept[1]


def is_loaded() -> bool:
    return _kept is not None


def release() -> None:
    """Forget the vectors; the next search reads them again."""
    global _kept
    _kept = None
