"""Small writes a person makes in quick succession, one after the other beside the server's loop.

An ``async def`` route that writes to the database holds up every other request
while it waits for its turn to write (seconds, while a library is read again).
As plain ``def`` routes they would run beside each other, and of two quick
clicks on a heart the first could be written last. ``in_order`` does both: the
loop stays free, and what came first is written first.
"""

from __future__ import annotations

import asyncio
import contextvars
import functools
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Callable

_writer = ThreadPoolExecutor(max_workers=1, thread_name_prefix="in-order")


def in_order(route: Callable[..., Any]) -> Callable[..., Any]:
    """Run a plain route in the one thread that does these writes in turn."""

    @functools.wraps(route)
    async def queued(*args: Any, **kwargs: Any) -> Any:
        # The open library travels in a context variable.
        run = functools.partial(contextvars.copy_context().run, route, *args, **kwargs)
        return await asyncio.get_running_loop().run_in_executor(_writer, run)

    return queued
