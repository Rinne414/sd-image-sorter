"""Put the export that already lies in a folder into the Recycle Bin.

A second export into the same folder leaves both sets there: the changed
captions beside the old ones, and a trainer reads both. The confirm offers to
clear the earlier one away first. Only files that export wrote itself go, and
only into the Recycle Bin.
"""

from __future__ import annotations

import json
import logging
import os
from pathlib import Path
from typing import Any, Dict, List, Optional, Union

import database as db
from config import ALLOWED_IMAGE_EXTENSIONS
from services.dataset_export._constants import EXPORT_MANIFEST_FILENAME
from services.dataset_export.planning import _move_file_to_trash
from services.dataset_export.v4_options import nl_twin_path
from utils.path_validation import normalize_user_path

logger = logging.getLogger(__name__)

CAPTION_SUFFIXES = frozenset({".txt", ".caption", ".json"})


def _read_manifest(folder: Path) -> Optional[Dict[str, Any]]:
    """The list the last plain copy export left, or None when it cannot be used.

    Trainer packages keep a list of their own kind, a cut list does not name
    every file, and after an export that moved the pictures the files in the
    folder are the user's only ones.
    """
    try:
        manifest = json.loads((folder / EXPORT_MANIFEST_FILENAME).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(manifest, dict) or "schema" in manifest:
        return None
    settings = manifest.get("settings")
    is_copy = isinstance(settings, dict) and settings.get("image_op") == "copy"
    is_whole = manifest.get("items_truncated") is False and isinstance(manifest.get("items"), list)
    return manifest if is_copy and is_whole else None


def _file_in(folder: Path, written: Any, suffixes: frozenset) -> Optional[Path]:
    """The listed file by its name in this folder: the list is a file anybody could have written."""
    if not isinstance(written, str) or not written:
        return None
    name = written.replace("\\", "/").rsplit("/", 1)[-1]
    path = folder / name
    if path.suffix.lower() not in suffixes or path.parent != folder or not path.is_file():
        return None
    return path


def earlier_export_files(folder: Path) -> List[Path]:
    """What the last export wrote into ``folder`` and still lies there, its list last.

    Empty when there is nothing that can safely go, also when one of the
    pictures has become a picture of a library since.
    """
    manifest = _read_manifest(folder)
    if manifest is None:
        return []
    pictures: Dict[str, Path] = {}
    captions: Dict[str, Path] = {}
    for item in manifest["items"]:
        if not isinstance(item, dict) or item.get("skipped_reason") or item.get("error"):
            continue
        picture = _file_in(folder, item.get("output_path"), frozenset(ALLOWED_IMAGE_EXTENSIONS))
        if picture is not None:
            pictures[os.path.normcase(picture.name)] = picture
        caption = _file_in(folder, item.get("caption_path"), CAPTION_SUFFIXES)
        if caption is None or caption.name == EXPORT_MANIFEST_FILENAME:
            continue
        captions[os.path.normcase(caption.name)] = caption
        twin = nl_twin_path(caption)
        if twin.is_file():
            captions[os.path.normcase(twin.name)] = twin
    if not pictures and not captions:
        return []
    if db.get_image_scan_state_by_paths([str(path) for path in pictures.values()]):
        return []
    return [*pictures.values(), *captions.values(), folder / EXPORT_MANIFEST_FILENAME]


def move_earlier_export_to_trash(output_folder: str) -> Dict[str, Union[int, str, None]]:
    """Move that export into the Recycle Bin; stop at the first file that cannot go.

    The list goes last, so what is left can be moved with another press.
    """
    files = earlier_export_files(Path(normalize_user_path(output_folder)))
    for moved, path in enumerate(files):
        try:
            _move_file_to_trash(str(path))
        except Exception as exc:  # noqa: BLE001 - the bin refuses in many ways; nothing is deleted instead
            logger.warning("dataset-export: %s could not go to the Recycle Bin: %s", path, exc)
            return {"moved": moved, "total": len(files), "stopped_at": path.name}
    return {"moved": len(files), "total": len(files), "stopped_at": None}
