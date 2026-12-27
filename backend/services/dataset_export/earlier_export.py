"""Put the exports that already lie in a folder into the Recycle Bin.

A second export into the same folder leaves both sets there: the changed
captions beside the old ones, and a trainer reads both. The confirm offers to
clear the earlier one away first. A copy export notes every file it writes,
with its size and time; only files that are still as they were written go, and
only into the Recycle Bin. What the user added or changed since stays.
"""

from __future__ import annotations

import json
import logging
import os
import stat
import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Dict, Iterable, Iterator, List, Optional, Set, Union

import database as db
from config import ALLOWED_IMAGE_EXTENSIONS
from services.dataset_export._constants import EXPORT_MANIFEST_FILENAME
from services.dataset_export.planning import _move_file_to_trash
from utils.path_validation import normalize_user_path

logger = logging.getLogger(__name__)

WRITTEN_SUFFIXES = frozenset({".txt", ".caption", ".json"}) | frozenset(ALLOWED_IMAGE_EXTENSIONS)
MASK_FOLDER = "mask"
# Some drives keep the time of a file only to two seconds.
TIME_SLACK_NS = 2_000_000_000


class FolderBusyError(RuntimeError):
    """An export is writing, or an earlier one is being moved away."""


class _Turn:
    """Exporting and moving an export away never overlap: the move goes by names,
    and an export running beside it writes new files under the same names."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._exports = 0
        self.is_clearing = False

    @contextmanager
    def exporting(self) -> Iterator[None]:
        with self._lock:
            if self.is_clearing:
                raise FolderBusyError
            self._exports += 1
        try:
            yield
        finally:
            with self._lock:
                self._exports -= 1

    @contextmanager
    def clearing(self) -> Iterator[None]:
        with self._lock:
            if self.is_clearing or self._exports:
                raise FolderBusyError
            self.is_clearing = True
        try:
            yield
        finally:
            with self._lock:
                self.is_clearing = False


FOLDER_TURN = _Turn()


def _manifest_of(folder: Path) -> Dict[str, Any]:
    try:
        manifest = json.loads((folder / EXPORT_MANIFEST_FILENAME).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    # A trainer package keeps a list of its own kind.
    return manifest if isinstance(manifest, dict) and "schema" not in manifest else {}


def _listed_files(folder: Path) -> Dict[str, Any]:
    """Name in the folder -> {size, mtime_ns}. Lists written before 2026-12-26 have none."""
    files = _manifest_of(folder).get("written_files")
    return files if isinstance(files, dict) else {}


def _path_in(folder: Path, name: Any) -> Optional[Path]:
    """The listed file, never one outside the folder: anybody could have written the list."""
    parts = name.split("/") if isinstance(name, str) else []
    if not parts or any(part in ("", ".", "..") or "\\" in part or ":" in part for part in parts):
        return None
    if len(parts) > 1 and parts[0] != MASK_FOLDER:
        return None
    path = folder.joinpath(*parts)
    if path.suffix.lower() not in WRITTEN_SUFFIXES or path.name == EXPORT_MANIFEST_FILENAME:
        return None
    if len(parts) > 1 and os.path.realpath(path.parent) != os.path.join(os.path.realpath(folder), *parts[:-1]):
        return None
    return path


def _is_as_written(path: Path, noted: Any) -> bool:
    try:
        seen = path.lstat()
        size, mtime_ns = int(noted["size"]), int(noted["mtime_ns"])
    except (OSError, KeyError, TypeError, ValueError):
        return False
    return (
        stat.S_ISREG(seen.st_mode)
        and seen.st_size == size
        and abs(seen.st_mtime_ns - mtime_ns) <= TIME_SLACK_NS
    )


def _still_there(folder: Path) -> Dict[str, Any]:
    """The listed files that nobody changed since."""
    return {
        name: noted
        for name, noted in _listed_files(folder).items()
        if (path := _path_in(folder, name)) is not None and _is_as_written(path, noted)
    }


def copies_still_there(folder: Path) -> List[str]:
    """Names of the files an export wrote there itself and nobody changed since."""
    return list(_still_there(folder))


def moved_names(folder: Path) -> List[str]:
    """Names of the pictures that exports moved there and that still lie there."""
    names = _manifest_of(folder).get("moved_files")
    return [
        name for name in (names if isinstance(names, list) else [])
        if (path := _path_in(folder, name)) is not None and path.is_file()
    ]


class WrittenFiles:
    """What one export writes into its folder, for the list it leaves there."""

    def __init__(self, folder: Path) -> None:
        self._folder = folder
        self._files: Dict[str, Dict[str, int]] = {}

    def note(self, *paths: Optional[Path]) -> None:
        for path in paths:
            if path is None:
                continue
            try:
                name = path.relative_to(self._folder).as_posix()
                seen = path.stat()
            except (OSError, ValueError):
                continue  # not noted means it is never moved away
            self._files[name] = {"size": seen.st_size, "mtime_ns": seen.st_mtime_ns}

    def with_earlier_ones(self) -> Dict[str, Any]:
        """Also the files of the exports before it: together they are what lies there."""
        return {**_still_there(self._folder), **self._files}


def names_in_a_library(folder: Path, pictures: Iterable[Path]) -> Set[str]:
    """Which of these pictures of the folder a library holds: their names, as this system compares them."""
    paths = list(pictures)
    found = {os.path.basename(path) for path in db.get_image_scan_state_by_paths([str(path) for path in paths])}
    # The same folder can have another spelling there: a junction, a drive letter.
    here = os.path.normcase(os.path.realpath(folder))
    known = [os.path.split(path) for path in db.get_image_paths_by_filenames([path.name for path in paths])]
    same = {parent for parent in {parent for parent, _ in known} if os.path.normcase(os.path.realpath(parent)) == here}
    found.update(name for parent, name in known if parent in same)
    return {os.path.normcase(name) for name in found}


def earlier_export_files(folder: Path) -> List[Path]:
    """What earlier exports wrote into ``folder`` and still lies there unchanged, their list last.

    Empty when there is nothing that can safely go, also when one of the
    pictures has become a picture of a library since.
    """
    files: Dict[str, Path] = {}
    for name in _still_there(folder):
        path = _path_in(folder, name)
        if path is not None:
            files[os.path.normcase(path)] = path
    pictures = [path for path in files.values() if path.parent == folder and path.suffix.lower() in ALLOWED_IMAGE_EXTENSIONS]
    if not files or names_in_a_library(folder, pictures):
        return []
    # The list also says which pictures were moved there: it stays as long as they do.
    return [*files.values(), *([] if moved_names(folder) else [folder / EXPORT_MANIFEST_FILENAME])]


def _count_changed(folder: Path) -> int:
    """Listed files that lie there in another state: the user's work by now."""
    unchanged = _still_there(folder)
    return sum(
        1
        for name in _listed_files(folder)
        if name not in unchanged and (path := _path_in(folder, name)) is not None and path.is_file()
    )


def move_earlier_export_to_trash(output_folder: str) -> Dict[str, Union[int, str, None]]:
    """Move those files into the Recycle Bin; stop at the first one that cannot go.

    The list goes last, so what is left can be moved with another press.
    """
    folder = Path(normalize_user_path(output_folder))
    files = earlier_export_files(folder)
    kept = _count_changed(folder) if files else 0
    for moved, path in enumerate(files):
        try:
            _move_file_to_trash(str(path))
        except Exception as exc:  # noqa: BLE001 - the bin refuses in many ways; nothing is deleted instead
            logger.warning("dataset-export: %s could not go to the Recycle Bin: %s", path, exc)
            return {"moved": moved, "total": len(files), "kept": kept, "stopped_at": path.name}
    return {"moved": len(files), "total": len(files), "kept": kept, "stopped_at": None}
