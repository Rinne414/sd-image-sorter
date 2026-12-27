"""The half-size file of PixAI v1.0: its tag table, and a card that answers a half-precision model with NaN."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

import tagger as tagger_module
from config import TAGGER_MODELS

LIGHT = "pixai-tagger-v1.0-light"
FULL = "pixai-tagger-v1.0"
ROWS = [
    ("1girl", 0), ("solo", 0), ("hatsune_miku", 4), ("vocaloid", 3), ("bkub", 1), ("highres", 5),
    ("rating:s", 9), ("rating:g", 9), ("rating:q", 9), ("rating:e", 9),
]


def _table(path: Path, rows=None) -> str:
    lines = [f"{index},{name},{category},0" for index, (name, category) in enumerate(ROWS)] if rows is None else rows
    path.write_text("\n".join(["tag_id,name,category,count", *lines]) + "\n", encoding="utf-8")
    return str(path)


def _tagger():
    tagger = object.__new__(tagger_module.WD14Tagger)
    tagger.model_name = LIGHT
    tagger._metadata_format = TAGGER_MODELS[LIGHT]["metadata_format"]
    return tagger


def test_the_table_reads_like_the_one_of_the_full_file(tmp_path):
    tagger = _tagger()

    tagger._load_tags(_table(tmp_path / "selected_tags.csv"))

    assert tagger.general_tags == [(0, "1girl"), (1, "solo"), (4, "bkub"), (5, "highres")]
    assert tagger.character_tags == [(2, "hatsune_miku")]
    assert tagger.copyright_tags == [(3, "vocaloid")]
    assert tagger._general_category_overrides == {"bkub": "artist", "highres": "meta"}
    assert tagger.rating_indices == {"sensitive": 6, "general": 7, "questionable": 8, "explicit": 9}
    assert len(tagger.tags) == len(ROWS)


@pytest.mark.parametrize(
    "keep, reason",
    [
        (lambda index: index != 2, "one after the other"),  # a row is missing: every tag after it would be another one
        (lambda index: index < 6, "cut off"),
    ],
)
def test_a_damaged_table_is_refused(tmp_path, keep, reason):
    rows = [f"{index},{name},{category},0" for index, (name, category) in enumerate(ROWS) if keep(index)]

    with pytest.raises(ValueError, match=reason):
        _tagger()._load_tags(_table(tmp_path / "selected_tags.csv", rows))


def test_both_files_are_asked_and_judged_the_same_way():
    light, full = TAGGER_MODELS[LIGHT], TAGGER_MODELS[FULL]
    same = [
        "image_size", "resize_mode", "pad_color", "input_layout", "input_normalization", "default_threshold",
        "default_character_threshold", "default_copyright_threshold", "default_max_tags_per_image", "writer_family",
    ]
    assert {key: light[key] for key in same} == {key: full[key] for key in same}
    # The light file has the sigmoid inside: a second one would call half of all tags true.
    assert (light["output_activation"], full["output_activation"]) == ("identity", "sigmoid")


def test_the_lists_know_that_both_files_are_one_tagger():
    from services.tagging.catalog import CatalogMixin

    said = {model["name"]: model["same_tags_as"] for model in CatalogMixin().get_tagger_models()["models"]}
    assert {name: other for name, other in said.items() if other} == {FULL: LIGHT}


class _Session:
    def __init__(self, provider: str, answer: np.ndarray):
        self._provider, self._answer = provider, answer

    def get_providers(self):
        return [self._provider]

    def run(self, _outputs, _inputs):
        return [self._answer]


def _asked(session) -> tagger_module.WD14Tagger:
    tagger = _tagger()
    tagger.session, tagger._input_name, tagger._output_index = session, "input", 0
    return tagger


NOTHING = np.full((1, 4), np.nan, dtype=np.float32)
SCORES = np.array([[0.9, 0.1, np.nan, 0.2]], dtype=np.float32)


def test_a_card_that_answers_with_nothing_but_nan_hands_over_to_the_cpu(monkeypatch):
    tagger = _asked(_Session("CUDAExecutionProvider", NOTHING))
    reasons = []

    def to_cpu(error):
        reasons.append(error)
        tagger.session = _Session("CPUExecutionProvider", SCORES)

    monkeypatch.setattr(tagger, "_fallback_to_cpu_session", to_cpu)
    monkeypatch.setattr(tagger, "_refresh_session_metadata", lambda: None)

    assert np.array_equal(tagger._run_inference(np.zeros((1, 3, 8, 8))), SCORES, equal_nan=True)
    assert isinstance(reasons[0], FloatingPointError)


def test_nothing_but_nan_on_the_cpu_is_an_error_and_not_a_picture_without_tags():
    with pytest.raises(FloatingPointError, match="without a single number"):
        _asked(_Session("CPUExecutionProvider", NOTHING))._run_inference(np.zeros((1, 3, 8, 8)))


def test_one_empty_picture_of_a_batch_is_enough():
    batch = np.concatenate([SCORES, NOTHING])
    with pytest.raises(FloatingPointError):
        _asked(_Session("CPUExecutionProvider", batch))._run_inference(np.zeros((2, 3, 8, 8)))
