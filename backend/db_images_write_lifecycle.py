"""Lifecycle write entry points for images (split from db_images_write.py).

``reconnect_image_source_path``, the deletions (``delete_images_by_ids`` /
``delete_images_by_paths`` / ``delete_image``),
``mark_pending_images_metadata_error``, ``update_image_path``, and the
``mark_image_unreadable`` / ``mark_image_unreadable_by_path`` /
``mark_image_readable`` transitions moved here verbatim in the 2026-07
db_images_write split; ``get_images_marked_missing`` and
``mark_returned_images_readable`` take the "file not found" mark off again. Consumers keep importing through the ``database``
facade (which re-exports these via ``db_images_write``); do not import this
module directly from feature code — ``db_images_write`` itself imports this
module at the end of its body, so a direct import that wins the race would
trip the managed import cycle and fail loudly.

The derived-state clear helpers stay in ``db_images_write``
(tests/test_derived_state_contract.py pins their writer statements to that
filename); the from-import below binds the SAME function object.

The unreadable transitions clear nothing: an unreachable file is not a changed
file, so its tags, captions, scores, embedding and digest stay. The next scan
that can read the file compares digests and drops the machine's work only when
the pixels differ; a reconnect hands the row back with everything on it.

Imports only from db_core / db_helpers / utils.source_paths /
utils.reported_cause / db_images_write / stdlib; it must not import from
``database``.
"""
import os
from datetime import datetime
from typing import Dict, Optional, List, Tuple

from utils.reported_cause import normalize_reported_cause
from utils.source_paths import build_indexed_image_lookup_candidates
from db_core import (
    get_db,
    _invalidate_facet_caches,
    _invalidate_tags_cache,
)
from db_favorite_paths import carry_favorite
from db_helpers import (
    _normalize_indexed_image_path,
    _path_query_match_clause,
)
from db_images_write import _sync_image_path_identity


def reconnect_image_source_path(
    image_id: int,
    new_path: str,
    *,
    source_mtime_ns: Optional[int] = None,
    source_size: Optional[int] = None,
    source_file_mtime: Optional[datetime] = None,
) -> None:
    """Reconnect a missing library row to a found file path without clearing derived data."""
    normalized_path = _normalize_indexed_image_path(new_path)
    filename = os.path.basename(normalized_path)
    with get_db() as conn:
        cursor = conn.cursor()
        carry_favorite(cursor, image_id, normalized_path)
        cursor.execute(
            """
            UPDATE images
            SET path = ?,
                filename = ?,
                is_readable = CASE
                    WHEN TRIM(COALESCE(read_error, '')) = ''
                         OR LOWER(COALESCE(read_error, '')) LIKE '%not found%'
                         OR LOWER(COALESCE(read_error, '')) LIKE '%missing%'
                    THEN 1
                    ELSE is_readable
                END,
                read_error = CASE
                    WHEN TRIM(COALESCE(read_error, '')) = ''
                         OR LOWER(COALESCE(read_error, '')) LIKE '%not found%'
                         OR LOWER(COALESCE(read_error, '')) LIKE '%missing%'
                    THEN NULL
                    ELSE read_error
                END,
                metadata_status = CASE
                    WHEN TRIM(COALESCE(read_error, '')) = ''
                         OR LOWER(COALESCE(read_error, '')) LIKE '%not found%'
                         OR LOWER(COALESCE(read_error, '')) LIKE '%missing%'
                    THEN 'complete'
                    ELSE COALESCE(metadata_status, 'complete')
                END,
                source_mtime_ns = COALESCE(?, source_mtime_ns),
                source_size = COALESCE(?, source_size),
                source_file_mtime = COALESCE(?, source_file_mtime)
            WHERE id = ?
            """,
            (
                normalized_path,
                filename,
                source_mtime_ns,
                source_size,
                source_file_mtime,
                image_id,
            ),
        )
        if cursor.rowcount:
            _sync_image_path_identity(cursor, image_id, normalized_path)
    _invalidate_tags_cache()

def delete_images_by_ids(image_ids: List[int]) -> int:
    """Delete many image rows in chunks and return the removed count."""
    if not image_ids:
        return 0

    removed = 0
    batch_size = 500

    with get_db() as conn:
        cursor = conn.cursor()
        for start in range(0, len(image_ids), batch_size):
            batch = image_ids[start:start + batch_size]
            placeholders = ",".join("?" * len(batch))
            cursor.execute(
                f"DELETE FROM images WHERE id IN ({placeholders})",
                batch,
            )
            removed += cursor.rowcount or 0

    if removed:
        _invalidate_tags_cache()
        _invalidate_facet_caches()

    return removed

def delete_images_by_paths(paths: List[str]) -> int:
    """Delete image rows by absolute file path."""
    if not paths:
        return 0

    removed = 0
    # Conservative path batch size: each path can expand to several lookup
    # candidates inside _path_query_match_clause, so keep batches small to
    # stay well under SQLite's 999 bound-variable limit per statement.
    batch_size = 100

    with get_db() as conn:
        cursor = conn.cursor()
        for start in range(0, len(paths), batch_size):
            path_batch = paths[start:start + batch_size]
            clause, params = _path_query_match_clause(path_batch)
            if not clause:
                continue
            cursor.execute(f"DELETE FROM images WHERE {clause}", params)
            removed += cursor.rowcount or 0

    if removed:
        _invalidate_tags_cache()
        _invalidate_facet_caches()

    return removed

def mark_pending_images_metadata_error(image_ids: List[int], read_error: str) -> int:
    """Mark pending metadata rows as errored without changing derived state."""
    normalized_ids = [int(image_id) for image_id in image_ids if image_id]
    if not normalized_ids:
        return 0

    placeholders = ",".join("?" for _ in normalized_ids)
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(
            f"""
            UPDATE images
            SET is_readable = 0,
                metadata_status = 'error',
                read_error = ?
            WHERE id IN ({placeholders})
              AND LOWER(COALESCE(metadata_status, '')) = 'pending'
            """,
            [read_error, *normalized_ids],
        )
        return int(cursor.rowcount or 0)

def update_image_path(image_id: int, new_path: str):
    """Update the path of an image after a successful move.

    Gallery requests can race with a move between the filesystem rename and
    this database update. If that stale read marked the old path as missing,
    the successful move must restore the row so the image does not disappear.
    """
    with get_db() as conn:
        cursor = conn.cursor()
        normalized_path = _normalize_indexed_image_path(new_path)
        new_filename = os.path.basename(normalized_path)
        # The file now at this path is the one that was just moved (a move never
        # overwrites a file). Another record still claiming the path is of a file
        # that went missing from here; left in place it made the move fail on the
        # unique path and put the file back (seen 2026-11-12: move a picture out
        # with Explorer, then move it back in the program).
        from utils.source_paths import indexed_image_path_casefold

        cursor.execute(
            "DELETE FROM images WHERE id != ? AND id IN "
            "(SELECT image_id FROM image_path_identities WHERE path_key = ?)",
            (image_id, indexed_image_path_casefold(normalized_path)),
        )
        carry_favorite(cursor, image_id, normalized_path)
        cursor.execute(
            """
            UPDATE images
            SET path = ?,
                filename = ?,
                is_readable = CASE
                    WHEN TRIM(COALESCE(read_error, '')) = ''
                         OR LOWER(COALESCE(read_error, '')) LIKE '%not found%'
                         OR LOWER(COALESCE(read_error, '')) LIKE '%missing%'
                    THEN 1
                    ELSE is_readable
                END,
                read_error = CASE
                    WHEN TRIM(COALESCE(read_error, '')) = ''
                         OR LOWER(COALESCE(read_error, '')) LIKE '%not found%'
                         OR LOWER(COALESCE(read_error, '')) LIKE '%missing%'
                    THEN NULL
                    ELSE read_error
                END,
                metadata_status = CASE
                    WHEN TRIM(COALESCE(read_error, '')) = ''
                         OR LOWER(COALESCE(read_error, '')) LIKE '%not found%'
                         OR LOWER(COALESCE(read_error, '')) LIKE '%missing%'
                    THEN 'complete'
                    ELSE COALESCE(metadata_status, 'complete')
                END
            WHERE id = ?
            """,
            (normalized_path, new_filename, image_id)
        )
        if cursor.rowcount:
            _sync_image_path_identity(cursor, image_id, normalized_path)

def _stored_unreadable_cause(read_error: Optional[str]) -> Optional[str]:
    """Keep SQL NULL as NULL; otherwise the same user-facing cause scan/move store.

    ``describe_readability_failure`` would turn empty/None into
    ``"Unreadable image"``. Callers that pass None or ``""`` must keep today's
    column shape, so this is ``normalize_reported_cause`` with None preserved.
    """
    if read_error is None:
        return None
    return normalize_reported_cause(read_error)

def mark_image_unreadable(image_id: int, read_error: Optional[str]) -> None:
    """Mark an indexed image as unreadable so normal workflows exclude it.

    Clears nothing derived from the picture. This runs on the "file not found"
    path, and ``ImageService._filter_and_mark_missing_images`` reaches it from
    an ordinary gallery listing, so an unplugged drive plus one page load used
    to delete every tag, AI caption, score and embedding on that drive with no
    prompt and no notice. Nothing about the image changed; we just cannot see
    it, and ``reconnect_image_source_path`` can hand the row back at any time.
    """
    stored_cause = _stored_unreadable_cause(read_error)
    with get_db() as conn:
        _mark_unreadable(conn.cursor(), image_id, stored_cause)
    _invalidate_tags_cache()


def mark_images_unreadable(checked_paths: Dict[int, str], read_error: Optional[str]) -> List[int]:
    """Mark rows unreadable in one transaction (same rule as ``mark_image_unreadable``).

    ``checked_paths`` maps each id to the path that was found missing; a row
    whose path changed since (a move in between) is left as it is. The write
    lock is taken before the paths are read, so no move can slip between the
    check and the mark. Returns the ids that were marked. The gallery listing marks every file it
    cannot find, and a connection and a commit per row (~6 ms) held the listing
    of a library on an unplugged drive for minutes.
    """
    if not checked_paths:
        return []
    stored_cause = _stored_unreadable_cause(read_error)
    marked: List[int] = []
    with get_db() as conn:
        conn.execute("BEGIN IMMEDIATE")
        cursor = conn.cursor()
        for image_id, checked_path in checked_paths.items():
            row = cursor.execute("SELECT path FROM images WHERE id = ?", (image_id,)).fetchone()
            if row is None or row[0] != checked_path:
                continue
            _mark_unreadable(cursor, image_id, stored_cause)
            marked.append(image_id)
    if marked:
        _invalidate_tags_cache()
    return marked


# Every caller that marks a file it could not find says so in these words; a
# file that is there and cannot be decoded has another cause.
_FILE_NOT_FOUND_SQL = "is_readable = 0 AND LOWER(COALESCE(read_error, '')) LIKE '%not found%'"


def get_images_marked_missing() -> List[Tuple[int, str]]:
    """``(id, path)`` of the open library's rows whose file was not found once."""
    from library_context import current_library_sql

    lib_sql, lib_params = current_library_sql()
    with get_db() as conn:
        rows = conn.execute(
            f"SELECT id, path FROM images WHERE {_FILE_NOT_FOUND_SQL} AND {lib_sql} ORDER BY id",
            lib_params,
        ).fetchall()
    return [(int(row[0]), str(row[1] or "")) for row in rows]


def mark_returned_images_readable(found_paths: Dict[int, str]) -> int:
    """Take the "file not found" mark off rows whose file is at its path again.

    The counterpart of ``mark_images_unreadable``: a drive that was not
    connected for a while. Marking cleared nothing, so the row comes back with
    everything on it. A row whose path or cause changed since is left alone.
    Returns how many came back.
    """
    if not found_paths:
        return 0
    with get_db() as conn:
        conn.execute("BEGIN IMMEDIATE")
        cursor = conn.cursor()
        listed_at = {
            image_id: cursor.execute("SELECT path FROM images WHERE id = ?", (image_id,)).fetchone()
            for image_id in found_paths
        }
        cursor.executemany(
            f"""
            UPDATE images
            SET is_readable = 1, read_error = NULL, metadata_status = 'complete'
            WHERE id = ? AND {_FILE_NOT_FOUND_SQL}
            """,
            [(image_id,) for image_id, path in found_paths.items() if listed_at[image_id] and listed_at[image_id][0] == path],
        )
        returned = cursor.rowcount
    if returned:
        _invalidate_tags_cache()
        _invalidate_facet_caches()
    return returned


def _mark_unreadable(cursor, image_id: int, stored_cause: Optional[str]) -> None:
    cursor.execute(
        """
        UPDATE images
        SET is_readable = 0,
            read_error = ?,
            metadata_status = 'error'
        WHERE id = ?
        """,
        (stored_cause, image_id),
    )

def mark_image_unreadable_by_path(path: str, read_error: Optional[str]) -> None:
    """Mark an existing image row as unreadable based on its file path.

    Same rule as ``mark_image_unreadable``: nothing derived from the picture is
    cleared, because being unreachable is not the same fact as having changed.
    """
    candidates = build_indexed_image_lookup_candidates(path)
    if not candidates:
        return

    with get_db() as conn:
        cursor = conn.cursor()
        clause, params = _path_query_match_clause(candidates)
        cursor.execute(
            f"""
            UPDATE images
            SET is_readable = 0,
                read_error = ?,
                metadata_status = 'error'
            WHERE {clause}
            """,
            [_stored_unreadable_cause(read_error), *params],
        )
    _invalidate_tags_cache()

def mark_image_readable(image_id: int) -> None:
    """Restore an image row to readable state after a successful re-parse."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            UPDATE images
            SET is_readable = 1,
                read_error = NULL,
                metadata_status = 'complete'
            WHERE id = ?
            """,
            (image_id,),
        )

def delete_image(image_id: int):
    """Delete an image from the database."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM images WHERE id = ?", (image_id,))
    _invalidate_tags_cache()
    _invalidate_facet_caches()
