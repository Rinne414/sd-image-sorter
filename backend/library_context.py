"""Request-scoped current library (long-lived workspace) id.

Frontend sends ``X-SD-Library-Id``. Missing/invalid values fall back to ``main``
so existing clients and tests keep working.
"""

from __future__ import annotations

import functools
from contextlib import contextmanager
from contextvars import ContextVar, Token
from typing import Any, Callable, Iterator, Optional

MAIN_LIBRARY_ID = "main"
LIBRARY_HEADER = "X-SD-Library-Id"

_current_library_id: ContextVar[str] = ContextVar(
    "sd_current_library_id",
    default=MAIN_LIBRARY_ID,
)


def normalize_library_id(value: Optional[str]) -> str:
    text = str(value or "").strip()
    if not text:
        return MAIN_LIBRARY_ID
    # Path-safe id: letters, digits, dash, underscore only.
    cleaned = "".join(ch for ch in text if ch.isalnum() or ch in "-_")
    return cleaned[:64] or MAIN_LIBRARY_ID


def get_current_library_id() -> str:
    return normalize_library_id(_current_library_id.get())


def current_library_sql(column: str = "library_id") -> tuple[str, tuple[str, ...]]:
    """Return ``column = ?`` and the active library id.

    Image listing already pins this filter. Aggregate helpers (counts, facets,
    folders, mass-tag iterators) must use the same clause so switching to an
    empty library cannot inherit another workspace's totals.

    library_id is ``NOT NULL DEFAULT 'main'`` on images, collections and
    dataset_projects, so the bare column is exact. Wrapping it (as the old
    ``COALESCE(column, 'main')`` did) stops SQLite from using any index on it.
    """
    lid = get_current_library_id()
    return f"{column} = ?", (lid,)


def set_current_library_id(library_id: Optional[str]) -> Token:
    return _current_library_id.set(normalize_library_id(library_id))


def reset_current_library_id(token: Token) -> None:
    _current_library_id.reset(token)


@contextmanager
def in_library(library_id: Optional[str]) -> Iterator[None]:
    """What happens inside belongs to this library, whichever one the page has open; None changes nothing."""
    token = set_current_library_id(library_id or get_current_library_id())
    try:
        yield
    finally:
        reset_current_library_id(token)


def names_its_library(query: Callable[..., Any]) -> Callable[..., Any]:
    """Lets a query be asked about one library (``library_id=``); without it, it is about the open one.

    Not for generators: between two answers the caller would be in that library, too.
    """

    @functools.wraps(query)
    def asked(*args: Any, library_id: Optional[str] = None, **kwargs: Any) -> Any:
        with in_library(library_id):
            return query(*args, **kwargs)

    return asked


def bind_library_id_from_header(header_value: Optional[str]) -> Token:
    return set_current_library_id(header_value)
