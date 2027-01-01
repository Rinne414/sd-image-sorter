"""Write over files without losing them.

The old file makes room while the new one is written. It comes back when the
new one did not get there, and goes to the Recycle Bin when it did.
"""

from __future__ import annotations

import filecmp
import logging
import os
from pathlib import Path
from typing import List, NamedTuple, Optional, Tuple

from utils.atomic_staging import create_staging_sibling, discard_staging_file, is_name_too_long
from utils.file_in_use import replace_once_free
from utils.unique_names import first_free_path

logger = logging.getLogger(__name__)

_MARK = " (replaced)"


class Leftover(NamedTuple):
    """A replaced file that is still in the folder, and why."""

    path: Path
    error: Exception


def _make_room(target: Path) -> Path:
    """Move ``target`` to a hidden name beside it."""
    away, descriptor = create_staging_sibling(target)
    os.close(descriptor)
    try:
        replace_once_free(target, away)
    except BaseException:
        discard_staging_file(away)
        raise
    return away


def _name_it(target: Path, away: Path) -> Path:
    """The old file gets a name that says what it was, or keeps the hidden one where that is impossible."""
    stem = target.stem
    # "_99" is room for the number a second file of that name gets.
    while len(stem) > 1 and is_name_too_long(target.with_name(f"{stem}{_MARK}_99{target.suffix}")):
        stem = stem[:-1]
    try:
        named = first_free_path(target.parent, f"{stem}{_MARK}", target.suffix)
        replace_once_free(away, named)
    except OSError:
        return away
    return named


def _offer_to_bin(target: Path, away: Path) -> Optional[Leftover]:
    """The file that stood at ``target`` goes to the Recycle Bin; what the bin refuses is returned."""
    import services.image_service as image_service

    named = _name_it(target, away)
    try:
        image_service.move_file_to_trash(str(named))
    except Exception as exc:  # noqa: BLE001 - the bin refuses in many ways
        if os.path.lexists(named):
            return Leftover(named, exc)
        logger.warning("The Recycle Bin took %s and reported an error: %s", named, exc)
    return None


def drop_replaced(target: Path, away: Path, *, is_replace_chosen: bool = True) -> Optional[Leftover]:
    """Where there is no Recycle Bin (a network drive), "replace" replaces for good, as chosen.

    Without that choice, or when it cannot be deleted (read-only), the old file stays beside the new one.
    """
    left = _offer_to_bin(target, away)
    if left is None:
        return None
    if is_replace_chosen:
        try:
            left.path.unlink()
            logger.warning("%s was replaced without a copy in the Recycle Bin: %s", target, left.error)
            return None
        except OSError as exc:
            left = Leftover(left.path, exc)
    logger.warning("The former %s stays as %s: %s", target, left.path.name, left.error)
    return left


class ReplacedFiles:
    """The files that make room for one picture's files; settled when the block ends.

    ``left``: old files that could go neither to the Recycle Bin nor back to their place.
    """

    def __init__(self, *, is_replace_chosen: bool) -> None:
        self._is_replace_chosen = is_replace_chosen
        self._away: List[Tuple[Path, Path, bool]] = []
        self.left: List[Leftover] = []

    def make_room(self, target: Path, *, is_copy: bool = False) -> None:
        """``is_copy``: an unchanged file an export wrote is no loss; it only comes back when the new one fails."""
        self._away.append((target, _make_room(target), is_copy))

    def __enter__(self) -> "ReplacedFiles":
        return self

    def __exit__(self, *_error: object) -> None:
        settled = (self._settle(*moved) for moved in self._away)
        self.left = [left for left in settled if left is not None]

    def _settle(self, target: Path, away: Path, is_copy: bool) -> Optional[Leftover]:
        if os.path.lexists(target) and is_copy:
            discard_staging_file(away)
            return None
        if os.path.lexists(target):
            return drop_replaced(target, away, is_replace_chosen=self._is_replace_chosen)
        try:
            os.replace(away, target)
        except OSError as exc:
            return Leftover(_name_it(target, away), exc)
        return None


def put_in_place(staged: Path, target: Path, *, must_keep: bool = False) -> Optional[Leftover]:
    """``staged`` takes the place of ``target``. The same content again changes nothing.

    ``must_keep``: without a Recycle Bin nothing is replaced, and an OSError says so.
    """
    if not target.is_file():
        os.replace(staged, target)
        return None
    if filecmp.cmp(staged, target, shallow=False):
        discard_staging_file(staged)
        return None
    away = _make_room(target)
    try:
        os.replace(staged, target)
    except BaseException:
        os.replace(away, target)
        raise
    if not must_keep:
        return drop_replaced(target, away)
    left = _offer_to_bin(target, away)
    if left is not None:
        os.replace(left.path, target)
        raise OSError(f"{target.name} could not go to the Recycle Bin: {left.error}") from left.error
    return None
