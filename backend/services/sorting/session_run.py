"""An ended manual sort becomes a run like any other, so it can be taken back later.

While a sort is open its own undo goes back press by press, and its history is
kept with the session. When it ends (finished, dropped, or replaced by another)
that history was the only way back and went with it. Here what the sort moved
or copied is written as one run journal (``move_journal.py``): "Recent moves
and copies" lists it, and its undo puts every file back.
"""

from __future__ import annotations

import logging
import os
from typing import Any, Dict, List, Optional

import db_sorted_marks
from services.sorting import move_journal

logger = logging.getLogger("services.sorting_service")


def _is_still_ours(entry: Dict[str, Any], operation: str) -> bool:
    """What the sort left behind is there; a copy changed since belongs to whoever changed it."""
    target, source = entry.get("new_path"), entry.get("original_path")
    if not target or not source or not os.path.isfile(target):
        return False
    if operation == "move" or not os.path.isfile(source):
        return True
    return os.path.getsize(target) == os.path.getsize(source)


def _shared_folder(folders: List[str]) -> str:
    """The folder the list names: the only one, or the one all of them lie in."""
    if len(folders) == 1:
        return folders[0]
    try:
        return os.path.commonpath(folders)
    except ValueError:  # on different drives
        return folders[0]


def _files_of(entries: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    return [
        {
            "image_id": int(entry["image_id"]),
            "source": entry["original_path"],
            "target": entry["new_path"],
            # An undo gives the picture back the mark it had before the sort.
            **(
                {"prior_sorted_mark": entry["prior_sorted_mark"], "marked_by": db_sorted_marks.SOURCE_MANUAL_SORT}
                if "prior_sorted_mark" in entry else {}
            ),
        }
        for entry in entries
    ]


def write_run_of(session: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Write what this session moved or copied as a run; its name, count and kind, or None when there was nothing."""
    operation = session.get("operation_mode", "move")
    entries = [
        entry
        for entry in session.get("history", [])
        if entry.get("action") == "move" and _is_still_ours(entry, operation)
    ]
    if not entries:
        return None
    folders = list(dict.fromkeys(os.path.dirname(entry["new_path"]) for entry in entries))
    try:
        token = move_journal.write_run(operation, _shared_folder(folders), folders, _files_of(entries))
    except OSError as exc:
        # The sort has ended all the same; only its way back in one go is missing.
        logger.error("Could not write the run of an ended sort: %s", exc)
        return None
    return {"run_token": token, "moved": len(entries), "operation": operation}
