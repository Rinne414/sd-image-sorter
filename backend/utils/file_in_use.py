"""Wait a moment for a file another handle is reading, instead of failing at once.

Windows refuses to rename, replace or delete a file that another handle holds
open without delete sharing, which is how Python, Pillow and antivirus scanners
open files. This server holds one itself while it sends a picture or builds its
thumbnail, so a sort key pressed the moment a picture appeared, or a save over
the picture on the screen, failed with "in use by another program". Those
handles close within moments: wait for them (about two seconds in all), then
report a refusal that is still there. Any other refusal is reported at once.
"""

from __future__ import annotations

import os
import time
from typing import Any, Callable

_SHARING_VIOLATION_WINERRORS = frozenset({32, 33})  # ERROR_SHARING_VIOLATION, ERROR_LOCK_VIOLATION
_ACCESS_DENIED_WINERROR = 5
_SHARED_FILE_RETRY_DELAYS = (0.05, 0.1, 0.2, 0.4, 0.4, 0.4, 0.4)


def _is_shared(error: OSError) -> bool:
    return getattr(error, "winerror", None) in _SHARING_VIOLATION_WINERRORS


def once_the_file_is_free(operation: Callable[..., Any], *args: Any) -> Any:
    """Run a rename or delete, waiting out another handle that is reading the file."""
    for delay in _SHARED_FILE_RETRY_DELAYS:
        try:
            return operation(*args)
        except OSError as exc:
            if not _is_shared(exc):
                raise
        time.sleep(delay)
    return operation(*args)


def _is_being_read(path: str) -> bool:
    """Whether a handle without delete sharing is open on the file; renaming it to its own name changes nothing and says so."""
    try:
        os.rename(path, path)
    except OSError as exc:
        return _is_shared(exc)
    return False


def replace_once_free(source: Any, target: Any) -> None:
    """``os.replace`` that waits for whoever reads ``source`` or ``target``.

    For a *target* that is being read Windows answers "access denied", the same
    as for a file that may not be changed, so that answer is waited out only
    while the target really is open somewhere.
    """
    source, target = str(source), str(target)
    for delay in _SHARED_FILE_RETRY_DELAYS:
        try:
            os.replace(source, target)
            return
        except OSError as exc:
            is_denied = getattr(exc, "winerror", None) == _ACCESS_DENIED_WINERROR
            if not _is_shared(exc) and not (is_denied and _is_being_read(target)):
                raise
        time.sleep(delay)
    os.replace(source, target)
