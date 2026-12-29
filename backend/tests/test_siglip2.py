"""The optional model that looks at the pictures: its files, its text side, its picture side."""

from __future__ import annotations

import importlib.util

import numpy as np
import pytest
from PIL import Image

import ai_runtime_guard
import optional_dependencies
import siglip2


@pytest.fixture(autouse=True)
def nothing_open():
    siglip2.release()
    yield
    siglip2.release()


@pytest.fixture
def files(tmp_path, monkeypatch):
    """The model's folder, in a folder of its own, with files of the right size."""
    monkeypatch.setattr(siglip2, "models_dir", lambda: tmp_path)
    for name, file in siglip2.FILES.items():
        with open(tmp_path / name, "wb") as handle:
            handle.truncate(file.size_bytes)
    return tmp_path


@pytest.fixture
def word_reader(monkeypatch):
    """The package that reads words counts as installed, also where only the core packages are."""
    real = importlib.util.find_spec
    monkeypatch.setattr(
        importlib.util,
        "find_spec",
        lambda name, *rest: object() if name == "tokenizers" else real(name, *rest),
    )
    monkeypatch.setattr(optional_dependencies, "ensure_imports", lambda names: None)


# ------------------------------------------------------------------- files
def test_it_counts_as_there_only_when_every_file_has_its_exact_size(files, word_reader):
    assert siglip2.is_installed() is True
    assert siglip2.health()["message_key"] == "models.siglip2.ready"

    with open(files / "vision_model.onnx", "r+b") as handle:
        handle.truncate(1000)  # a download that was cut off

    assert siglip2.is_installed() is False
    health = siglip2.health()
    assert health["available"] is False
    assert health["model_path"] is None
    assert health["message_key"] == "models.siglip2.missing"
    assert "658 MB" in health["message"]


def test_without_the_package_that_reads_words_it_is_not_there(files, monkeypatch):
    """The first start installs only the core packages; "ready" without this one was a lie."""
    real = importlib.util.find_spec
    monkeypatch.setattr(
        importlib.util,
        "find_spec",
        lambda name, *rest: None if name == "tokenizers" else real(name, *rest),
    )
    assert siglip2.is_installed() is False
    assert siglip2.health()["message_key"] == "models.siglip2.missing"


def test_prepare_also_installs_the_package_that_reads_words(tmp_path, monkeypatch):
    asked = []
    monkeypatch.setattr(siglip2, "models_dir", lambda: tmp_path)
    monkeypatch.setattr(siglip2.pinned_download, "fetch", lambda *a, **k: None)
    monkeypatch.setattr(optional_dependencies, "ensure_imports", asked.append)
    siglip2.prepare(lambda *a, **k: None)
    assert asked == [["tokenizers"]]


def test_prepare_fetches_the_three_pinned_files(tmp_path, monkeypatch, word_reader):
    monkeypatch.setattr(siglip2, "models_dir", lambda: tmp_path)
    fetched = []
    monkeypatch.setattr(
        siglip2.pinned_download,
        "fetch",
        lambda file, path, download, model_name: fetched.append(
            (file.remote_path, path.name, file.revision, len(file.sha256))
        ),
    )

    assert siglip2.prepare(lambda *a, **k: None) == {"siglip2_path": str(tmp_path)}

    assert fetched == [
        ("onnx/vision_model.onnx", "vision_model.onnx", siglip2.REVISION, 64),
        ("onnx/text_model_int8.onnx", "text_model_int8.onnx", siglip2.REVISION, 64),
        ("tokenizer.json", "tokenizer.json", siglip2.REVISION, 64),
    ]


# ------------------------------------------------------------------- words
class FakeTextSession:
    def __init__(self):
        self.seen = []

    def run(self, outputs, inputs):
        assert outputs == ["pooler_output"]
        ids = inputs["input_ids"]
        self.seen.append(ids)
        return [np.full((1, siglip2.DIM), 3.0, dtype=np.float32)]


@pytest.fixture
def text_side(files, monkeypatch):
    """A small tokenizer of the real library that pads and cuts, as the model's own file says to."""
    pytest.importorskip("tokenizers")
    from tokenizers import Tokenizer, models, pre_tokenizers

    letters = {letter: 10 + n for n, letter in enumerate("abcdefghijklmnopqrstuvwxyz")}
    words = {"red": 2, "umbrella": 3, "伞": 4, "зонт": 5, "[UNK]": 6}
    tokenizer = Tokenizer(
        models.WordPiece(
            {**words, **letters, **{f"##{k}": v + 100 for k, v in letters.items()}},
            unk_token="[UNK]",
        )
    )
    tokenizer.pre_tokenizer = pre_tokenizers.Whitespace()
    tokenizer.enable_padding(length=64)
    tokenizer.enable_truncation(max_length=4)
    tokenizer.save(str(files / "tokenizer.json"))
    session = FakeTextSession()
    monkeypatch.setattr(siglip2, "_open_session", lambda name, *, on_card: session)
    return session


def test_a_text_is_read_in_lower_case_ended_and_filled_up_to_64(text_side):
    vector = siglip2.look_for("Red UMBRELLA")

    (ids,) = text_side.seen
    assert ids.dtype == np.int64
    assert ids.tolist() == [[2, 3, 1] + [0] * 61]
    assert vector.shape == (siglip2.DIM,)
    assert np.linalg.norm(vector) == pytest.approx(1.0, abs=1e-5)


def test_a_long_text_keeps_its_first_63_pieces_and_the_end_mark(text_side):
    siglip2.look_for("red " * 40 + "umbrella " * 40)

    (ids,) = text_side.seen
    assert ids.tolist() == [[2] * 40 + [3] * 23 + [1]]


@pytest.mark.parametrize("text", ["zxqwv", "xq3 zzk"])
def test_letters_that_are_no_words_are_not_looked_for(text_side, text):
    assert siglip2.look_for(text) is None
    assert text_side.seen == []


@pytest.mark.parametrize("text", ["伞", "зонт", "red"])
def test_a_short_word_of_any_script_is_looked_for(text_side, text):
    assert siglip2.look_for(text) is not None


def test_the_next_page_of_a_search_does_not_run_the_model_again(text_side):
    assert siglip2.look_for("red") is siglip2.look_for("red")
    assert len(text_side.seen) == 1


def test_a_search_does_not_wait_for_a_tagging_run(text_side):
    import threading

    answers = []
    with ai_runtime_guard.exclusive_ai_runtime("wd14-tagger-inference"):
        search = threading.Thread(
            target=lambda: answers.append(siglip2.look_for("red"))
        )
        search.start()
        search.join(timeout=10)

    assert len(answers) == 1


# ---------------------------------------------------------------- pictures
def test_a_picture_is_squashed_to_the_model_s_size_and_range():
    image = Image.new("RGB", (400, 100), (255, 0, 0))

    data = siglip2.picture_input(image)

    assert data.shape == (3, 224, 224)
    assert data.dtype == np.float32
    assert data[0].min() == data[0].max() == 1.0
    assert data[1].max() == data[2].max() == -1.0


class FakePictureSession:
    """Answers the known vector for the check picture and the picture's mean colour for others."""

    def __init__(self, on_card: bool, *, wrong: bool = False, full: bool = False):
        self.on_card = on_card
        self.wrong = wrong
        self.full = full
        self.known = np.load(siglip2._CHECK_VECTOR).astype(np.float32)

    def get_providers(self):
        own = ["CUDAExecutionProvider"] if self.on_card else []
        return [*own, "CPUExecutionProvider"]

    def get_inputs(self):
        return [type("Input", (), {"name": "pixel_values"})()]

    def run(self, _outputs, inputs):
        batch = inputs["pixel_values"]
        if len(batch) == 1 and np.array_equal(batch[0], siglip2.check_picture()):
            return [(self.known[::-1] if self.wrong else self.known)[None]]
        if self.full:
            raise RuntimeError("Failed to allocate memory")
        vectors = np.ones((len(batch), siglip2.DIM), dtype=np.float32)
        vectors[:, 0] = 2 + batch.mean(axis=(1, 2, 3))
        return [vectors]


@pytest.fixture
def card(monkeypatch):
    """A computer with a graphics card; ``card`` says how the model behaves on it."""
    behaviour = {}
    opened = []

    def open_session(name, *, on_card):
        assert name == "vision_model.onnx"
        opened.append("card" if on_card else "processor")
        return FakePictureSession(on_card, **(behaviour if on_card else {}))

    import onnxruntime

    monkeypatch.setattr(siglip2, "_open_session", open_session)
    monkeypatch.setattr(
        onnxruntime,
        "get_available_providers",
        lambda: ["CUDAExecutionProvider", "CPUExecutionProvider"],
    )
    behaviour_and_log = type("Card", (), {"behaviour": behaviour, "opened": opened})
    return behaviour_and_log


def _look_at(encoder, *colours):
    items = [
        ("", encoder.prepare_style_input(Image.new("RGB", (9, 9), colour)))
        for colour in colours
    ]
    return encoder.extract_style_vectors_and_identifications(items, top_k=5)


def test_the_card_is_used_when_it_sees_the_known_picture_right(card):
    encoder = siglip2.PictureEncoder()

    (first, artist), (second, _) = _look_at(encoder, (0, 0, 0), (255, 255, 255))

    assert encoder.on_card is True
    assert card.opened == ["card"]
    assert artist is None
    assert np.linalg.norm(first) == pytest.approx(1.0, abs=1e-5)
    assert first[0] < second[0]


def test_a_card_that_answers_wrong_is_not_used(card):
    card.behaviour["wrong"] = True
    encoder = siglip2.PictureEncoder()

    assert len(_look_at(encoder, (0, 0, 0))) == 1

    assert encoder.on_card is False
    assert card.opened == ["card", "processor"]


def test_a_card_that_runs_full_hands_the_pictures_to_the_processor(card):
    card.behaviour["full"] = True
    encoder = siglip2.PictureEncoder()

    assert len(_look_at(encoder, (0, 0, 0), (9, 9, 9))) == 2

    assert encoder.on_card is False
    assert card.opened == ["card", "processor"]


def test_another_model_that_needs_the_card_gets_it_and_the_next_picture_opens_it_again(
    card,
):
    encoder = siglip2.PictureEncoder()
    _look_at(encoder, (0, 0, 0))

    ai_runtime_guard.release_gpu_residents()

    assert encoder.model_loaded is False
    assert len(_look_at(encoder, (0, 0, 0))) == 1
    assert card.opened == ["card", "card"]


def test_the_known_vector_is_one_of_the_model_s():
    vector = np.load(siglip2._CHECK_VECTOR).astype(np.float32)
    assert vector.shape == (siglip2.DIM,)
    assert np.linalg.norm(vector) == pytest.approx(1.0, abs=1e-3)
