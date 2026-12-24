"""The anchors of kept pictures (Favorites): the file path a heart hangs on, and taking it along when that path changes.

Favorites are remembered by path in ``favorite_paths``, so that clearing and
rescanning a library keeps them. Whoever writes another path into an image row
must call :func:`carry_favorite` first, or the picture is no longer kept.

Imports only from utils.source_paths / stdlib.
"""
import sqlite3
from typing import Dict, List

from utils.source_paths import (
    indexed_image_path_casefold,
    indexed_image_path_legacy_keys,
    is_case_insensitive_indexed_path,
    normalize_indexed_image_path,
)


def _favorite_path_identity(path: str) -> tuple[str, int]:
    """Return the canonical Favorites key and match mode."""
    normalized = normalize_indexed_image_path(path)
    if not normalized:
        raise ValueError("Cannot favorite an image with an empty path")
    if is_case_insensitive_indexed_path(normalized):
        return indexed_image_path_casefold(normalized), 0
    return normalized, 1


def _promote_legacy_favorite_identities(
    cursor: sqlite3.Cursor,
    legacy_path_keys: List[str],
) -> None:
    """Replace resolvable legacy casefold anchors with exact POSIX identities."""
    keys = list(dict.fromkeys(legacy_path_keys))
    if not keys:
        return

    placeholders = ",".join("?" * len(keys))
    legacy_rows = cursor.execute(
        "SELECT path_key, added_at FROM favorite_paths "
        f"WHERE match_case = 0 AND path_key IN ({placeholders})",
        keys,
    ).fetchall()
    added_at_by_key = {str(row[0]): str(row[1]) for row in legacy_rows}
    if not added_at_by_key:
        return

    anchors_by_casefold: Dict[str, List[str]] = {}
    for legacy_key in added_at_by_key:
        canonical_key = indexed_image_path_casefold(legacy_key)
        anchors_by_casefold.setdefault(canonical_key, []).append(legacy_key)

    canonical_keys = list(anchors_by_casefold)
    canonical_placeholders = ",".join("?" * len(canonical_keys))
    image_paths = cursor.execute(
        "SELECT DISTINCT i.path "
        "FROM image_path_identities p "
        "INDEXED BY idx_image_path_identities_path_key "
        "JOIN images i ON i.id = p.image_id "
        f"WHERE p.path_key IN ({canonical_placeholders})",
        canonical_keys,
    ).fetchall()
    exact_identities: List[tuple[str, int, str]] = []
    materialized_anchors: set[str] = set()
    for row in image_paths:
        image_path = str(row[0] or "")
        path_key, match_case = _favorite_path_identity(image_path)
        if match_case == 1:
            canonical_key = indexed_image_path_casefold(image_path)
            for legacy_key in anchors_by_casefold.get(canonical_key, []):
                exact_identities.append(
                    (
                        path_key,
                        match_case,
                        added_at_by_key[legacy_key],
                    )
                )
                materialized_anchors.add(legacy_key)
    if exact_identities:
        cursor.executemany(
            "INSERT OR IGNORE INTO favorite_paths "
            "(path_key, match_case, added_at) VALUES (?, ?, ?)",
            exact_identities,
        )
    if materialized_anchors:
        materialized = list(materialized_anchors)
        materialized_placeholders = ",".join("?" * len(materialized))
        cursor.execute(
            "DELETE FROM favorite_paths WHERE match_case = 0 "
            f"AND path_key IN ({materialized_placeholders})",
            materialized,
        )


def carry_favorite(cursor: sqlite3.Cursor, image_id: int, new_path: str) -> None:
    """The heart of a picture goes where its file goes. Call it before the row gets the new path.

    A heart left at the new path belongs to a file that was there before and is
    dropped: the picture arriving there brings its own state.
    """
    row = cursor.execute("SELECT path FROM images WHERE id = ?", (image_id,)).fetchone()
    if row is None or not row[0]:
        return
    old = _favorite_path_identity(row[0])
    new = _favorite_path_identity(new_path)
    if old == new:
        return
    if old[1] == 1:
        _promote_legacy_favorite_identities(cursor, indexed_image_path_legacy_keys(old[0]))
    heart = cursor.execute(
        "SELECT added_at FROM favorite_paths WHERE path_key = ? AND match_case = ?", old
    ).fetchone()
    cursor.executemany(
        "DELETE FROM favorite_paths WHERE path_key = ? AND match_case = ?", (old, new)
    )
    if heart is not None:
        cursor.execute(
            "INSERT INTO favorite_paths (path_key, match_case, added_at) VALUES (?, ?, ?)",
            (*new, heart[0]),
        )
