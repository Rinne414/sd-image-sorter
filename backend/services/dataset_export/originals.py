"""Which files in the export folder are the user's own and no exported copy.

After an export with "move" the folder holds the only file of every picture.
Exporting there again must leave them where they lie, also with "copy": a copy
beside each would put every picture there twice. "Replace same names" must not
write over them. Whatever else would be written over and is no
unchanged copy of an export (a text somebody edited, a picture put there by
hand, files of a version that kept no list) goes to the Recycle Bin first.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, FrozenSet, Iterable, List, Optional

from config import ALLOWED_IMAGE_EXTENSIONS
from services.dataset_export.earlier_export import copies_still_there, moved_names, names_in_a_library
from services.dataset_export.planning import _iter_requested_scan_paths, _output_mode
from services.dataset_export.v4_options import nl_twin_path
from services.dataset_naming import name_keys


@dataclass(frozen=True)
class FolderOriginals:
    """``pictures`` and the texts beside them (``captions``) as ``name_keys``, ``copies`` as paths.

    ``moved``: names of the pictures that an earlier export moved there.
    """

    moves: bool = False
    moved: FrozenSet[str] = frozenset()
    pictures: FrozenSet[str] = frozenset()
    captions: FrozenSet[str] = frozenset()
    copies: FrozenSet[str] = frozenset()

    def leaves(self, place: Path) -> bool:
        """A picture of this export that lies there already: is it only its text that is written?"""
        return self.moves or os.path.normcase(place.name) in self.moved


def _changes_pictures(request: Any) -> bool:
    """A cropped or resized picture is another one than the file that lies there."""
    steps = (getattr(request, name, None) for name in ("subject_crop", "bucket_resize", "watermark_removal"))
    return any(step is not None and step.enabled for step in steps)


def _keys(paths: Iterable[Path]) -> FrozenSet[str]:
    return frozenset(key for path in paths for key in name_keys(path))


def _own_sources(folder: Path, request: Any) -> List[Path]:
    """Files this export was asked for that already lie in its folder, however their path spells it."""
    here = os.path.normcase(os.path.realpath(folder))
    is_here: Dict[str, bool] = {}
    found = []
    for asked in [*(request.image_paths or []), *_iter_requested_scan_paths(request)]:
        parent, name = os.path.split(str(asked))
        if parent not in is_here:
            is_here[parent] = os.path.normcase(os.path.realpath(parent)) == here
        if is_here[parent]:
            found.append(folder / name)
    return found


def originals_in(folder: Optional[Path], request: Any, caption_extension: str) -> FolderOriginals:
    moves = request.image_op == "move"
    if folder is None or _output_mode(request) != "folder" or not folder.is_dir():
        return FolderOriginals(moves=moves)
    here = frozenset(os.path.normcase(name) for name in moved_names(folder))
    moved = frozenset() if _changes_pictures(request) else here
    copies = frozenset(os.path.normcase(folder / name) for name in copies_still_there(folder))
    # Without "replace" a name that is on the disk is never used again anyway.
    if request.overwrite_policy != "overwrite":
        return FolderOriginals(moves=moves, moved=moved, copies=copies)
    with os.scandir(folder) as entries:
        pictures = [
            Path(entry.path)
            for entry in entries
            if Path(entry.name).suffix.lower() in ALLOWED_IMAGE_EXTENSIONS and os.path.normcase(entry.path) not in copies
        ]
    own = names_in_a_library(folder, pictures) | here
    kept = [path for path in pictures if os.path.normcase(path.name) in own]
    kept.extend(_own_sources(folder, request))
    captions = [path.with_suffix(caption_extension) for path in kept]
    return FolderOriginals(
        moves=moves,
        moved=moved,
        pictures=_keys(kept),
        captions=_keys([*captions, *map(nl_twin_path, captions)]),
        copies=copies,
    )


def is_original(path: Path, before: FolderOriginals) -> bool:
    """For files named after a picture, such as its mask: is this place taken by a picture of the user's?"""
    return bool(name_keys(path) & before.pictures) or bool(names_in_a_library(path.parent, [path]))


def _says(path: Path, text: str) -> bool:
    try:
        return path.read_text(encoding="utf-8") == text
    except (OSError, UnicodeDecodeError):
        return False


def worth_keeping(targets: Iterable[Optional[Path]], texts: Dict[Path, str], before: FolderOriginals) -> List[Path]:
    """Files that would be written over and that no export can write again.

    ``texts``: what the text files among the targets are going to say; one that says so already is no loss.
    """
    return [
        path for path in targets
        # A folder of that name is not written over: the write itself fails and says so.
        if path is not None and path.is_file() and os.path.normcase(path) not in before.copies
        and not (path in texts and _says(path, texts[path]))
    ]
