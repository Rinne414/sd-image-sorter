"""What never belongs in the log file: keys, passwords, and the text a request carries in its address.

httpx writes the whole address of every request to the log. Up to 3.11 a Gemini
key travelled there, a translation still carries the words to translate, and an
address can hold a name and password ("https://name:password@host/v1", the usual
way to write a proxy). The log is what people attach to a bug report, so
addresses are written without their login and without what follows their
question mark.
"""

from __future__ import annotations

import logging
import re
from pathlib import Path

logger = logging.getLogger(__name__)

_PRIVATE = (
    # A line of any length is read once: an address inside an address begins anew.
    r"(https?://(?:(?!https?://)[^\s\"'<>?])*\?)(?!\*\*\*)[^\s\"'<>]+",
    r"(://)(?!\*\*\*@)[^\s\"'<>/@]+(?=@)",
)
_IN_TEXT = [re.compile(pattern, re.IGNORECASE) for pattern in _PRIVATE]
_IN_BYTES = [re.compile(pattern.encode(), re.IGNORECASE) for pattern in _PRIVATE]


def without_secrets(text: str) -> str:
    """The text with every address cut short: no login, nothing after the question mark."""
    for pattern in _IN_TEXT:
        text = pattern.sub(r"\1***", text)
    return text


class LogFileFormatter(logging.Formatter):
    """Lines and tracebacks as they go into the log file."""

    def format(self, record: logging.LogRecord) -> str:
        return without_secrets(super().format(record))


def clean_log_files(log_path: Path) -> None:
    """Cut the addresses short in the log files that versions up to 3.11 wrote."""
    for path in log_path.parent.glob(f"{log_path.name}*"):
        try:
            written = cleaned = path.read_bytes()
            for pattern in _IN_BYTES:
                cleaned = pattern.sub(rb"\1***", cleaned)
            if cleaned != written:
                path.write_bytes(cleaned)
        except OSError as exc:
            logger.warning("Could not take the addresses out of the old log %s: %s", path.name, exc)
