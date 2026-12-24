"""Opset 22 models are marked 21, so ONNX Runtime 1.21 can run them on the GPU."""

from types import SimpleNamespace

import pytest

from onnx_opset import as_opset_21


def _message(field: int, payload: bytes) -> bytes:
    return bytes([field << 3 | 2, len(payload)]) + payload


def _model(*opsets: tuple[bytes, int]) -> bytes:
    model = b"\x08\x0a" + _message(2, b"pytorch") + _message(7, b"\x42\x02\x10\x16")
    for domain, version in opsets:
        model += _message(8, (_message(1, domain) if domain else b"") + bytes([2 << 3, version]))
    return model


def _write(tmp_path, data: bytes) -> str:
    path = tmp_path / "model.onnx"
    path.write_bytes(data)
    return str(path)


def test_only_the_main_opset_number_changes(tmp_path):
    before = _model((b"com.microsoft", 22), (b"", 22))

    after = as_opset_21(_write(tmp_path, before))

    assert after == _model((b"com.microsoft", 22), (b"", 21))


@pytest.mark.parametrize("version", [11, 17, 21, 23])
def test_other_versions_are_left_alone(tmp_path, version):
    assert as_opset_21(_write(tmp_path, _model((b"", version)))) is None


@pytest.mark.parametrize("data", [b"", b"\xff\xff", b"not a model at all", b"\x42\x7f\x10"])
def test_a_damaged_file_is_left_to_onnx_runtime(tmp_path, data):
    assert as_opset_21(_write(tmp_path, data)) is None


ON_CARD = SimpleNamespace(get_providers=lambda: ["CUDAExecutionProvider"])


@pytest.mark.parametrize("providers, marked", [
    (["CUDAExecutionProvider", "CPUExecutionProvider"], True),
    (["CPUExecutionProvider"], False),
])
def test_the_detector_hands_the_marked_model_to_the_gpu_only(tmp_path, monkeypatch, providers, marked):
    import censor

    path = _write(tmp_path, _model((b"", 22)))
    seen = []
    monkeypatch.setattr(censor, "ort", SimpleNamespace(InferenceSession=lambda source, **_kwargs: seen.append(source) or ON_CARD))

    opened = censor.open_onnx_session(path, None, providers)
    assert getattr(opened, "_session", opened) is ON_CARD
    assert seen == [_model((b"", 21)) if marked else path]


def test_a_model_that_refuses_the_mark_opens_as_it_is(tmp_path, monkeypatch):
    import censor

    path = _write(tmp_path, _model((b"", 22)))

    def session(source, **_kwargs):
        if isinstance(source, bytes):
            raise RuntimeError("bfloat16 needs opset 22")
        return ON_CARD

    monkeypatch.setattr(censor, "ort", SimpleNamespace(InferenceSession=session))

    assert censor.open_onnx_session(path, None, ["CUDAExecutionProvider"])._session is ON_CARD
