"""The notes an ONNX file carries (its ``metadata_props``), read without loading the model.

A session of onnxruntime answers the same question, but it builds the whole
network first (about a tenth of a second for a small one, more for a big one)
and needs the AI runtime for itself. The notes are a few hundred bytes: the
file is a list of numbered fields, and everything else is stepped over.
"""

import os
from pathlib import Path
from typing import BinaryIO, Dict, Tuple

# onnx.proto: ModelProto.metadata_props, a StringStringEntryProto { key = 1; value = 2 }.
_NOTES_FIELD = 14
_KEY, _VALUE = 1, 2
# How a field is stored: a number, 8 bytes, a length with that many bytes, 4 bytes.
_NUMBER, _EIGHT_BYTES, _BLOCK, _FOUR_BYTES = 0, 1, 2, 5
_LONGEST_NUMBER = 10


def _number(source: BinaryIO) -> int:
    value = 0
    for place in range(_LONGEST_NUMBER):
        byte = source.read(1)
        if not byte:
            raise ValueError("the file ends inside a number")
        value |= (byte[0] & 0x7F) << (7 * place)
        if byte[0] < 0x80:
            return value
    raise ValueError("not an ONNX file: a number does not end")


def _entry(block: bytes) -> Tuple[str, str]:
    parts = {_KEY: b"", _VALUE: b""}
    at = 0
    while at < len(block):
        field, at = _number_in(block, at)
        size, at = _number_in(block, at)
        if field & 7 != _BLOCK or at + size > len(block):
            raise ValueError("not an ONNX file: a note is not a pair of texts")
        parts[field >> 3] = block[at : at + size]
        at += size
    return parts[_KEY].decode("utf-8", "replace"), parts[_VALUE].decode("utf-8", "replace")


def _number_in(block: bytes, at: int) -> Tuple[int, int]:
    value = 0
    for place in range(_LONGEST_NUMBER):
        if at >= len(block):
            raise ValueError("a note ends inside a number")
        byte = block[at]
        at += 1
        value |= (byte & 0x7F) << (7 * place)
        if byte < 0x80:
            return value, at
    raise ValueError("not an ONNX file: a number does not end")


def read_onnx_notes(path: Path) -> Dict[str, str]:
    """``{name: text}`` of the notes in the file. Raises ``ValueError`` when it is no ONNX file, ``OSError`` when it cannot be read."""
    notes: Dict[str, str] = {}
    with open(path, "rb") as source:
        end = os.fstat(source.fileno()).st_size
        while source.tell() < end:
            tag = _number(source)
            field, kind = tag >> 3, tag & 7
            if kind == _NUMBER:
                _number(source)
                continue
            if kind == _BLOCK:
                size = _number(source)
            elif kind in (_EIGHT_BYTES, _FOUR_BYTES):
                size = 8 if kind == _EIGHT_BYTES else 4
            else:
                raise ValueError(f"not an ONNX file: field kind {kind}")
            if field == 0 or source.tell() + size > end:
                raise ValueError("not an ONNX file: a field is longer than the file")
            if field == _NOTES_FIELD and kind == _BLOCK:
                name, text = _entry(source.read(size))
                notes[name] = text
            else:
                source.seek(size, os.SEEK_CUR)
    return notes
