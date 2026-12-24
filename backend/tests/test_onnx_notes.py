"""The notes of an ONNX file are read without loading the model (onnx_notes.py)."""

import onnxruntime
import pytest

import model_health_paths
from onnx_notes import read_onnx_notes


def number(value: int) -> bytes:
    out = bytearray()
    while value > 0x7F:
        out.append(value & 0x7F | 0x80)
        value >>= 7
    return bytes([*out, value])


def block(field: int, content: bytes) -> bytes:
    return number(field << 3 | 2) + number(len(content)) + content


def note(name: str, text: str) -> bytes:
    return block(14, block(1, name.encode()) + block(2, text.encode()))


VERSION = number(1 << 3) + number(8)
NETWORK = block(7, b"\x72\x05names" * 5000)
NAMES = "{0: 'face', 1: 'hand', 10: 'foot'}"


@pytest.fixture
def model(tmp_path):
    path = tmp_path / "parts-seg.onnx"
    path.write_bytes(
        VERSION + block(2, b"pytorch") + note("stride", "32") + NETWORK + note("names", NAMES)
    )
    return path


def test_the_notes_stand_before_and_after_the_network(model):
    assert read_onnx_notes(model) == {"stride": "32", "names": NAMES}


def test_a_file_without_notes_has_none(tmp_path):
    path = tmp_path / "plain.onnx"
    path.write_bytes(VERSION + NETWORK)
    assert read_onnx_notes(path) == {}


@pytest.mark.parametrize(
    "content",
    [
        b"<html>404 Not Found</html>",
        b"\xff" * 64,
        VERSION + number(7 << 3 | 2) + number(1 << 40),
        VERSION + block(14, b"\x0a\xff\x01x"),
        VERSION + b"\x80",
    ],
    ids=["a web page", "no end of a number", "longer than the file", "a broken note", "cut off"],
)
def test_what_is_no_model_is_refused(tmp_path, content):
    path = tmp_path / "broken.onnx"
    path.write_bytes(content)
    with pytest.raises(ValueError):
        read_onnx_notes(path)
    assert model_health_paths._load_yolo_class_names(path) == []


def test_the_model_list_names_the_classes_without_loading_the_model(model, monkeypatch):
    def load(*_args, **_kwargs):
        raise AssertionError("the list of models must not load one")

    monkeypatch.setattr(onnxruntime, "InferenceSession", load)
    assert model_health_paths._load_yolo_class_names(model) == ["face", "hand", "foot"]
    # The weights beside it carry the same names.
    assert model_health_paths._load_yolo_class_names(model.with_suffix(".pt")) == [
        "face",
        "hand",
        "foot",
    ]
