"""ONNX Runtime with GPU support installed, and no card that starts: the processor works with its own settings."""

from __future__ import annotations

import sys
from types import SimpleNamespace

import pytest

import anime_aesthetic
import ccip
import censor
import oppai_oracle_tagger
import runtime_env
import tagger
from checked_session import CheckedSession

CARD = "CUDAExecutionProvider"
PROCESSOR = "CPUExecutionProvider"


class _Options:
    intra_op_num_threads = None

    def add_session_config_entry(self, _key, _value):
        pass


class _Runtime:
    """Names the card's provider, and silently opens every model on the processor unless ``starts``."""

    ExecutionMode = SimpleNamespace(ORT_SEQUENTIAL="seq")
    GraphOptimizationLevel = SimpleNamespace(ORT_ENABLE_ALL="all", ORT_ENABLE_BASIC="basic")
    SessionOptions = _Options

    def __init__(self, starts: bool = False) -> None:
        self.starts, self.opened = starts, []

    def get_available_providers(self):
        return [CARD, PROCESSOR]

    def InferenceSession(self, _source, sess_options=None, providers=None, **_more):
        self.opened.append((providers[0], sess_options.intra_op_num_threads))
        on_card = self.starts and providers[0] == CARD
        return SimpleNamespace(get_providers=lambda: [CARD, PROCESSOR] if on_card else [PROCESSOR])


@pytest.fixture
def runtime(monkeypatch):
    fake = _Runtime()
    monkeypatch.setitem(sys.modules, "onnxruntime", fake)
    monkeypatch.setattr(runtime_env, "prepare_onnxruntime_environment", lambda: None)
    for module in (censor, tagger, oppai_oracle_tagger):
        monkeypatch.setattr(module, "ort", fake)
    monkeypatch.setattr("multiprocessing.cpu_count", lambda: 16)
    monkeypatch.delenv("TAGGER_CPU_THREADS", raising=False)
    return fake


@pytest.fixture
def model_file(tmp_path):
    path = tmp_path / "model_feat.onnx"
    path.write_bytes(b"model")
    return path


def _card_options():
    options = _Options()
    options.intra_op_num_threads = 2
    return options


def test_a_detector_works_with_four_threads_and_looks_once(runtime, model_file):
    opened = censor.open_onnx_session(str(model_file), _card_options(), [CARD, PROCESSOR])

    assert runtime.opened[-1] == (PROCESSOR, 4)
    assert not isinstance(opened, CheckedSession), "looking twice guards against the card's memory only"


def test_a_detector_on_a_card_that_starts_is_checked(runtime, model_file):
    runtime.starts = True

    assert isinstance(censor.open_onnx_session(str(model_file), _card_options(), [CARD, PROCESSOR]), CheckedSession)
    assert len(runtime.opened) == 1


def test_same_character_works_with_four_threads(runtime, model_file, monkeypatch):
    monkeypatch.setattr(ccip.CCIPModel, "model_dir", model_file.parent)

    ccip.CCIPModel()._get_session(model_file.name)

    assert runtime.opened[-1] == (PROCESSOR, 4)


def test_grading_works_with_four_threads(runtime, tmp_path, monkeypatch):
    monkeypatch.setattr(anime_aesthetic, "files_in_use", lambda: (tmp_path / "m.onnx", tmp_path / "s.npz"))
    monkeypatch.setattr(anime_aesthetic, "_load_samples", lambda _path: ("xs", "ys"))
    for name in ("_session", "_session_uses_gpu", "_samples"):
        monkeypatch.setattr(anime_aesthetic, name, None)

    anime_aesthetic._load_locked(use_gpu=True)

    assert runtime.opened == [(CARD, 2), (PROCESSOR, 4)]


@pytest.mark.parametrize("make, threads", [
    (lambda: tagger.WD14Tagger(model_path="m.onnx", tags_path="t.csv", use_gpu=True), 7),
    (lambda: oppai_oracle_tagger.OppaiOracleTagger(model_path="m.onnx", tags_path="t.csv", use_gpu=True), 8),
])
def test_a_tagger_works_with_the_threads_of_the_processor(runtime, monkeypatch, make, threads):
    model = make()
    for name, answer in {
        "_get_model_paths": ("m.onnx", "t.csv"), "_load_tags": None, "_refresh_session_metadata": None,
        "_ensure_cpu_memory": None, "_gpu_has_room": True,
    }.items():
        if hasattr(model, name):
            monkeypatch.setattr(model, name, lambda *_args, answer=answer, **_kwargs: answer)
    if isinstance(model, tagger.WD14Tagger):
        monkeypatch.setattr(model, "_create_session", lambda path, _tags, options, providers: runtime.InferenceSession(path, options, providers))
        model.load()
    else:
        monkeypatch.setattr(model, "_model_config", lambda: {})
        with pytest.raises(AttributeError):  # the stand-in has no inputs to look at
            model.load()

    assert runtime.opened == [(CARD, 2), (PROCESSOR, threads)]
    assert model.use_gpu is False
