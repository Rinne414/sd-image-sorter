"""Make a set: pick from the new pictures, cover, order, export, in one page.

Two things live here. The page's own progress (what was kept, the covered
areas, the order) is one small JSON file per program, keyed by library, so the
browser and the desktop program continue the same set. And the export of one
picture: turned upright first, because the page draws its boxes on the picture
as viewers show it; a box used on the file's raw frame would cover the wrong
place on a rotated photo.
"""

from __future__ import annotations

import json
import os
import threading
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Set

from fastapi import HTTPException
from PIL import Image, ImageOps

import config
from library_context import get_current_library_id
from services.output_registry import remember_saved_output
from services.publish_service import _ENCODER_OPTIONS, _OUTPUT_FORMATS, _validated_output_folder

FILENAME = "make-set.json"
NUMBER_WIDTH = 3
_lock = threading.Lock()


def _path() -> Path:
    return Path(config.STATE_DIR) / FILENAME


def _read() -> Dict[str, Any]:
    path = _path()
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except ValueError:
        # Damaged (a crash of the disk, an edit by hand): keep it aside, never overwrite it.
        os.replace(path, path.with_suffix(".json.damaged"))
        return {}
    return data if isinstance(data, dict) else {}


def get_state() -> Optional[Dict[str, Any]]:
    """The open library's unfinished set, or None."""
    with _lock:
        return _read().get(get_current_library_id())


def picked_ids() -> Set[int]:
    """The pictures kept in the set of any library: an id stands for one picture in all of them."""
    with _lock:
        states = [state for state in _read().values() if isinstance(state, dict)]
    return {int(key) for state in states for key, value in (state.get("choice") or {}).items() if value == "keep"}


def set_state(state: Dict[str, Any]) -> None:
    library_id = get_current_library_id()
    with _lock:
        everything = {**_read(), library_id: state}
        path = _path()
        path.parent.mkdir(parents=True, exist_ok=True)
        staged = path.with_suffix(".json.tmp")
        staged.write_text(json.dumps(everything, ensure_ascii=False), encoding="utf-8")
        os.replace(staged, path)


def _clean_name(name: str) -> str:
    from utils.path_validation import sanitize_filename

    # A slash is part of the name here, not a path (sanitize keeps only the last part of one).
    raw = str(name or "").strip().replace("/", "_").replace("\\", "_")
    return sanitize_filename(raw).strip(" .") if raw else ""


def create_set_folder(folder: str, name: str) -> Dict[str, str]:
    """Make this set's own new folder, so a second set of the day never mixes with the first."""
    parent = _validated_output_folder(folder)
    day = datetime.now().strftime("%Y%m%d")
    clean = _clean_name(name)
    base = f"{day}-{clean}" if clean else day
    parent.mkdir(parents=True, exist_ok=True)
    number = 1
    while True:
        target = parent / (base if number == 1 else f"{base}_{number}")
        try:
            target.mkdir()
            return {"folder": str(target), "prefix": f"{day}{clean}"}
        except FileExistsError:
            number += 1


def _upright_picture(path: str) -> Image.Image:
    with Image.open(path) as opened:
        if getattr(opened, "is_animated", False):
            raise HTTPException(status_code=422, detail="Animated pictures cannot go into a set")
        return ImageOps.exif_transpose(opened)


def _inside(regions: List[List[int]], size: tuple[int, int]) -> List[tuple[int, int, int, int]]:
    """Regions clipped to the picture; one that misses it altogether is an error, not a silent skip."""
    width, height = size
    clipped = []
    for x1, y1, x2, y2 in regions:
        box = (max(0, x1), max(0, y1), min(width, x2), min(height, y2))
        if box[2] <= box[0] or box[3] <= box[1]:
            raise HTTPException(status_code=422, detail="A covered area lies outside the picture")
        clipped.append(box)
    return clipped


def export_picture(
    image_id: int, regions: List[List[int]], folder: str, prefix: str, number: int
) -> Dict[str, str]:
    """Write one picture of the set: upright, covered, without generation info."""
    import database as db
    from censor import Censor
    from services.censor.output_io import _normalize_censor_source, _save_pillow_image_atomically
    from services.censor_service import CensorService
    from services.image_metadata_writer import prepare_image_for_save

    row = db.get_image_by_id(image_id)
    if not row:
        raise HTTPException(status_code=404, detail="Image not found")
    source = row["path"]
    if not source or not os.path.isfile(source):
        raise HTTPException(status_code=404, detail="The original file is missing on disk")
    target = _validated_output_folder(folder)
    if not target.is_dir():
        raise HTTPException(status_code=404, detail="The set's folder is gone")

    image = _normalize_censor_source(_upright_picture(source))
    if regions:
        # block_size 0 = 1/100 of the long side, at least 4 px (the page previews the same).
        image = Censor.apply_censoring(
            image, _inside(regions, image.size), style="mosaic", block_size=0
        )
    image = CensorService()._strip_all_metadata(image)

    extension = Path(source).suffix.lower()
    if extension not in _OUTPUT_FORMATS:
        extension = ".png"
    pil_format, options = _ENCODER_OPTIONS[_OUTPUT_FORMATS[extension]]
    destination = target / f"{_clean_name(prefix)}{number:0{NUMBER_WIDTH}d}{extension}"
    image = prepare_image_for_save(image, pil_format, [])
    _save_pillow_image_atomically(image, str(destination), pil_format, dict(options))
    remember_saved_output(str(destination))
    return {"name": destination.name, "path": str(destination)}
