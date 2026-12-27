"""ONNX Runtime and PyTorch share the graphics card files, whichever model runs first."""

import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

import runtime_env

BACKEND = Path(runtime_env.__file__).resolve().parent

# These open their models on the processor only.
ON_THE_PROCESSOR = {"ccip.py", "clip_multilingual.py"}
# This one opens what the module beside it has prepared.
PREPARED_ELSEWHERE = {"oppai_oracle_loader.py": "oppai_oracle_tagger.py"}


def _sources() -> dict:
    return {
        path.relative_to(BACKEND).as_posix(): path.read_text(encoding="utf-8")
        for path in BACKEND.rglob("*.py")
        if path.relative_to(BACKEND).parts[0] not in {"venv", "tests"}
    }


def test_every_model_on_the_card_shares_the_files_of_pytorch():
    """Without it SAM 3, ToriiGate and the artist finder fail with "WinError 127
    ... cudnn_cnn64_9.dll" after a search, a rating or a cut-out, until a restart."""
    sources = _sources()
    openers = {name for name, text in sources.items() if ".InferenceSession(" in text}
    assert {"tagger.py", "censor.py", "siglip2.py", "birefnet_matting.py"} <= openers

    forgotten = [
        name
        for name in openers - ON_THE_PROCESSOR
        if "load_card_libraries()" not in sources[PREPARED_ELSEWHERE.get(name, name)]
    ]

    assert not forgotten, (
        f"{forgotten} open a model on the graphics card: call "
        "runtime_env.load_card_libraries() first"
    )
    for name in ON_THE_PROCESSOR:
        assert "CUDAExecutionProvider" not in sources[name]


@pytest.mark.parametrize(
    ("providers", "expected"),
    [
        (["CUDAExecutionProvider", "CPUExecutionProvider"], 1),
        (["CPUExecutionProvider"], 0),
    ],
)
def test_they_are_loaded_once_and_only_where_there_is_a_card(
    monkeypatch, providers, expected
):
    calls = []
    fake = SimpleNamespace(
        preload_dlls=lambda: calls.append(1),
        get_available_providers=lambda: providers,
    )
    monkeypatch.setitem(sys.modules, "onnxruntime", fake)
    monkeypatch.setattr(runtime_env, "_card_libraries_loaded", False)

    runtime_env.load_card_libraries()
    runtime_env.load_card_libraries()

    assert len(calls) == expected
