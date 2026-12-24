"""A picture as it was before its info was edited in place, kept so that Undo brings back the very same file.

Writing the old fields again is no undo: a workflow, the characters' prompts
and the copy hidden in the pixels are not among the fields of the editor. The
copies live in the program's temporary folder for as long as the program runs.
"""

from __future__ import annotations

import logging
import shutil
import threading
import time
import uuid
from pathlib import Path
from typing import Dict, Optional, Tuple

import config

logger = logging.getLogger(__name__)

MOST_KEPT = 20
_LEFTOVER_SECONDS = 24 * 60 * 60

_lock = threading.Lock()
_kept: Dict[str, Tuple[Path, Path]] = {}


def _folder() -> Path:
    folder = Path(config.get_temp_dir()) / "edited-originals"
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def _clear_leftovers(folder: Path) -> None:
    """Copies of an earlier run of the program: nobody can ask for them any more."""
    in_use = {copy for _path, copy in _kept.values()}
    oldest = time.time() - _LEFTOVER_SECONDS
    for candidate in folder.iterdir():
        if candidate not in in_use and candidate.stat().st_mtime < oldest:
            candidate.unlink(missing_ok=True)


def keep(picture: Path) -> Optional[str]:
    """Copy the picture away and return the word that brings it back, or None when that failed."""
    token = uuid.uuid4().hex
    try:
        folder = _folder()
        copy = folder / f"{token}{picture.suffix}"
        shutil.copyfile(picture, copy)
        with _lock:
            _clear_leftovers(folder)
            _kept[token] = (picture, copy)
            dropped = [_kept.pop(old) for old in list(_kept)[:-MOST_KEPT]]
        for _path, old_copy in dropped:
            old_copy.unlink(missing_ok=True)
    except OSError as error:
        logger.warning("The picture before the edit could not be kept, so it has no undo: %s", error)
        return None
    return token


def take(token: str) -> Optional[Tuple[Path, Path]]:
    """Where the picture was and its copy; a word counts once. The caller deletes the copy with ``drop``."""
    with _lock:
        return _kept.pop(token, None)


def drop(token: Optional[str]) -> None:
    """Forget a copy nobody needs, such as that of a save that failed."""
    kept = take(token) if token else None
    if kept:
        kept[1].unlink(missing_ok=True)


def put_back(token: str, kept: Tuple[Path, Path]) -> None:
    """Undo did not work: the word stays good for another try."""
    with _lock:
        _kept[token] = kept
