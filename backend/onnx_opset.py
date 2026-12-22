"""Let the GPU run ONNX models saved in opset 22.

ONNX Runtime 1.21 (the pinned Windows GPU build) has no CUDA kernel for the
opset 22 versions of Conv and ConvTranspose. It says nothing and runs them on
the CPU: the bundled privacy detector took 2 s a picture instead of 0.1 s.
Opset 22 only allowed bfloat16 in existing operators, so a model without it
means the same when marked opset 21.
"""

from __future__ import annotations

from pathlib import Path
from typing import Iterator, Optional

_OPSET_IMPORT_FIELD = 8  # ModelProto.opset_import
_VERSION_FIELD = 2  # OperatorSetIdProto.version
_DOMAIN_FIELD = 1  # OperatorSetIdProto.domain
_FROM, _TO = 22, 21
_MAX_BYTES = 1 << 30


def _varint(data: bytes, at: int) -> tuple[int, int]:
    value = shift = 0
    while True:
        byte = data[at]
        at += 1
        value |= (byte & 0x7F) << shift
        if byte < 0x80:
            return value, at
        shift += 7


def _fields(data: bytes, at: int, end: int) -> Iterator[tuple[int, int, int]]:
    """(field number, start of its value, end of its value) of one protobuf message."""
    while at < end:
        key, at = _varint(data, at)
        wire = key & 7
        if wire == 0:
            start = at
            _, at = _varint(data, at)
        elif wire == 2:
            size, start = _varint(data, at)
            at = start + size
        elif wire in (1, 5):
            start, at = at, at + (8 if wire == 1 else 4)
        else:
            raise ValueError("not a protobuf message")
        if at > end:
            raise ValueError("cut off")
        yield key >> 3, start, at


def as_opset_21(model_path: str) -> Optional[bytes]:
    """The model marked opset 21 when it is a plain opset 22 file, otherwise None."""
    path = Path(model_path)
    if path.stat().st_size > _MAX_BYTES:
        return None
    data = path.read_bytes()
    try:
        for field, start, end in _fields(data, 0, len(data)):
            if field != _OPSET_IMPORT_FIELD:
                continue
            parts = {number: (a, b) for number, a, b in _fields(data, start, end)}
            domain = data[slice(*parts.get(_DOMAIN_FIELD, (0, 0)))]
            if domain in (b"", b"ai.onnx") and _VERSION_FIELD in parts:
                a, _ = parts[_VERSION_FIELD]
                if _varint(data, a)[0] != _FROM:
                    return None
                return data[:a] + bytes([_TO]) + data[a + 1 :]
    except (IndexError, ValueError):
        return None
    return None
