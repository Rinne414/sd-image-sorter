"""Text files other programs wrote: Notepad on a Chinese or Japanese Windows does not save every file as UTF-8."""

from __future__ import annotations

import codecs
import locale

# Code pages in which two bytes make one character; text in them must not be taken for GB2312.
_TWO_BYTE_PAGES = frozenset({"cp932", "cp936", "cp949", "cp950"})


def _is_private(character: str) -> bool:
    """Characters without a meaning of their own: they show that the coding was the wrong one."""
    return "\ue000" <= character <= "\uf8ff"


def decode_text(payload: bytes) -> str:
    """The text of a file: UTF-8, UTF-16 with its mark, else the code page of this computer or Chinese.

    Raises UnicodeDecodeError when it is none of them.
    """
    if payload.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)):
        return payload.decode("utf-16")
    try:
        return payload.decode("utf-8-sig")
    except UnicodeDecodeError as not_utf8:
        page = locale.getencoding().lower()
        # GB2312 needs pairs of high bytes, which Western text does not have.
        first = (page,) if page in _TWO_BYTE_PAGES else ("gb2312", page)
        for coding in (*first, "gb18030", "big5"):
            try:
                text = payload.decode(coding)
            except UnicodeDecodeError:
                continue
            if not any(_is_private(character) for character in text):
                return text
        raise not_utf8
