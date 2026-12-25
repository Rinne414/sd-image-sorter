"""A deleted collection can be brought back: its name, place and pictures wait in a small file.

The database forgets the collection at once, so nothing can still put pictures
into it. ``bring_back`` writes it again under its old id, so a key of manual
sorting that pointed at it points at it again. The newest ``KEPT`` files stay.
"""

from __future__ import annotations

import json
import logging
import os
import re
import sqlite3
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

import config
from db_core import get_db

logger = logging.getLogger(__name__)

KEPT = 20
_TOKEN = re.compile(r"[0-9a-f]{32}")
_FIELDS = ("id", "slug", "name", "folder_path", "library_id", "parent_id", "created_at")
_PICTURE = "prompt, negative_prompt, checkpoint, loras, metadata_json, created_at, width, height, file_size"


def _folder() -> Path:
    return Path(config.STATE_DIR) / "collections-trash"


def keep(cursor: sqlite3.Cursor, collection_id: int) -> str:
    """Write down a collection that is about to be deleted; answers the token ``bring_back`` takes."""
    row = cursor.execute(
        f"SELECT {', '.join(_FIELDS)} FROM collections WHERE id = ?", (collection_id,)
    ).fetchone()
    inner = cursor.execute(
        "SELECT id FROM collections WHERE parent_id = ?", (collection_id,)
    ).fetchall()
    pictures = cursor.execute(
        "SELECT source_image_id, added_at FROM collection_items WHERE collection_id = ? ORDER BY id",
        (collection_id,),
    ).fetchall()
    kept = {
        "collection": dict(zip(_FIELDS, tuple(row))),
        "inner": [each[0] for each in inner],
        "pictures": [tuple(each) for each in pictures],
    }
    folder = _folder()
    folder.mkdir(parents=True, exist_ok=True)
    token = uuid.uuid4().hex
    staging = folder / f"{token}.tmp"
    staging.write_text(json.dumps(kept, ensure_ascii=False, default=str), encoding="utf-8")
    os.replace(staging, folder / f"{token}.json")
    _forget_the_oldest(folder)
    return token


def _forget_the_oldest(folder: Path) -> None:
    files = sorted(folder.glob("*.json"), key=lambda each: each.stat().st_mtime, reverse=True)
    for old in files[KEPT:]:
        try:
            old.unlink()
        except OSError:
            logger.debug("Could not remove an old deleted collection", exc_info=True)


def _free_slug(cursor: sqlite3.Cursor, slug: str, library_id: str) -> str:
    """The old slug, or with a number when another collection took it meanwhile."""
    free, number = slug, 2
    while cursor.execute(
        "SELECT 1 FROM collections WHERE slug = ? AND library_id = ?", (free, library_id)
    ).fetchone():
        free, number = f"{slug}-{number}", number + 1
    return free


def _write(cursor: sqlite3.Cursor, row: Dict[str, Any], inner: List[int], pictures: List[Any]) -> None:
    lifted_to = row["parent_id"]
    parent = cursor.execute(
        "SELECT id FROM collections WHERE id = ? AND library_id = ?", (lifted_to, row["library_id"])
    ).fetchone()
    row = {
        **row,
        "slug": _free_slug(cursor, row["slug"], row["library_id"]),
        "parent_id": parent[0] if parent else None,
    }
    cursor.execute(
        f"INSERT INTO collections ({', '.join(_FIELDS)}) VALUES ({', '.join('?' * len(_FIELDS))})",
        [row[field] for field in _FIELDS],
    )
    # What was inside goes in again, unless somebody put it elsewhere meanwhile.
    cursor.executemany(
        "UPDATE collections SET parent_id = ? WHERE id = ? AND library_id = ? AND parent_id IS ?",
        [(row["id"], each, row["library_id"], row["parent_id"]) for each in inner],
    )
    # In the order they were put in; a picture the program no longer has stays out.
    cursor.execute(
        f"""
        INSERT INTO collection_items (collection_id, source_image_id, copied_path, {_PICTURE}, added_at)
        SELECT ?, i.id, i.path, {', '.join(f'i.{name.strip()}' for name in _PICTURE.split(','))},
               json_extract(kept.value, '$[1]')
        FROM json_each(?) kept CROSS JOIN images i ON i.id = json_extract(kept.value, '$[0]')
        ORDER BY kept.key
        """,
        (row["id"], json.dumps(pictures)),
    )


def waiting() -> List[Dict[str, Any]]:
    """The deleted collections of this library that ``bring_back`` still knows, the newest first."""
    from library_context import get_current_library_id

    library_id = get_current_library_id()
    found = []
    for path in _folder().glob("*.json"):
        try:
            kept = json.loads(path.read_text(encoding="utf-8"))
            deleted_at = path.stat().st_mtime
        except (OSError, ValueError):
            logger.warning("A deleted collection could not be read: %s", path.name, exc_info=True)
            continue
        if kept["collection"]["library_id"] == library_id:
            found.append({
                "restore_id": path.stem,
                "name": kept["collection"]["name"],
                "count": len(kept["pictures"]),
                "deleted_at": deleted_at,
            })
    return sorted(found, key=lambda each: each["deleted_at"], reverse=True)


def bring_back(token: str) -> Optional[Dict[str, Any]]:
    """The collection as it was, or ``None`` when nothing (more) waits under this token in this library."""
    from library_context import get_current_library_id

    if not _TOKEN.fullmatch(token):
        return None
    path = _folder() / f"{token}.json"
    try:
        kept = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    row = kept["collection"]
    if row["library_id"] != get_current_library_id():
        return None
    with get_db() as conn:
        conn.execute("BEGIN IMMEDIATE")
        cursor = conn.cursor()
        if cursor.execute("SELECT 1 FROM collections WHERE id = ?", (row["id"],)).fetchone():
            return None
        _write(cursor, row, kept["inner"], kept["pictures"])
    path.unlink(missing_ok=True)
    return {"id": row["id"], "name": row["name"]}
