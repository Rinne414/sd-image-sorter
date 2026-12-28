"""Reads the database file through once at the start, so the first pages do not wait for the disk.

A picture's row is wide (it carries its metadata), so whatever counts the
library touches tens of thousands of places all over the file. With the file
still on the disk that took 1.8 s per count for 25,000 pictures on a fast SSD,
and far longer on a hard disk; read from front to back first (0.4 s) it takes
0.14 s (measured 2026-12-28). The operating system keeps what was read only as
long as nobody else needs the memory.
"""

from __future__ import annotations

import os

import psutil

CHUNK_BYTES = 8 * 1024 * 1024


def read_ahead(path: str) -> int:
    """Read the file into the system's cache; returns how many bytes were read.

    A file that would take more than half of the free memory is left alone: it
    would only push out what other programs keep there.
    """
    try:
        if os.path.getsize(path) > psutil.virtual_memory().available // 2:
            return 0
        done = 0
        with open(path, "rb", buffering=0) as handle:
            while chunk := handle.read(CHUNK_BYTES):
                done += len(chunk)
        return done
    except FileNotFoundError:
        return 0
