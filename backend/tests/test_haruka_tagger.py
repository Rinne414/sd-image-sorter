"""Haruka-Tagger: its tag file, and what its registry entry makes of the scores."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest

import tagger as tagger_module
from config import TAGGER_MODELS

NAME = "haruka-tagger"
TAGS = [
    ("1girl", "general"), ("rating_s", "rating"), ("era_2023_2025", "year"), ("rating_g", "rating"),
    ("hatsune_miku", "character"), ("vocaloid", "copyright"), ("wlop", "artist"), ("solo", "general"),
    ("rating_q", "rating"), ("rating_e", "rating"),
]


def _file(path: Path, tags=TAGS, **changes) -> str:
    said = {
        "total_tags": len(tags),
        "idx_to_tag": {str(index): name for index, (name, _category) in enumerate(tags)},
        "tag_to_category": dict(tags),
    }
    path.write_text(json.dumps({**said, **changes}), encoding="utf-8")
    return str(path)


@pytest.fixture
def tagger(tmp_path):
    entry = TAGGER_MODELS[NAME]
    made = tagger_module.WD14Tagger(model_name=NAME, use_gpu=False)
    made._metadata_format, made._output_activation = entry["metadata_format"], entry["output_activation"]
    made._artist_threshold = entry["artist_threshold"]
    made._load_tags(_file(tmp_path / "haruka-tagger_metadata.json"))
    return made


def test_every_tag_keeps_its_number_and_the_guess_of_the_year_is_left_out(tagger):
    assert tagger.general_tags == [(0, "1girl"), (6, "wlop"), (7, "solo")]
    assert tagger.character_tags == [(4, "hatsune_miku")]
    assert tagger.copyright_tags == [(5, "vocaloid")]
    assert tagger._general_category_overrides == {"wlop": "artist"}
    assert tagger.rating_indices == {"sensitive": 1, "general": 3, "questionable": 8, "explicit": 9}
    assert len(tagger.tags) == len(TAGS)


@pytest.mark.parametrize(
    "changes, reason",
    [
        ({"total_tags": len(TAGS) + 1}, "does not number"),
        ({"idx_to_tag": {"0": "1girl", "2": "solo"}, "total_tags": 2}, "does not number"),
        ({"idx_to_tag": None}, "is not the tag file"),
    ],
)
def test_a_damaged_tag_file_is_refused(tagger, tmp_path, changes, reason):
    with pytest.raises(ValueError, match=reason):
        tagger._load_tags(_file(tmp_path / "damaged.json", **changes))


def _logit(share: float) -> float:
    return float(np.log(share / (1 - share)))


def _said(tagger, artist: float):
    entry = TAGGER_MODELS[NAME]
    shares = [0.9, 0.8, 0.99, 0.1, 0.7, 0.6, artist, 0.2, 0.05, 0.05]
    return tagger._process_probs(
        np.array([_logit(share) for share in shares]), entry["default_threshold"], entry["default_character_threshold"]
    )


def test_the_numbers_of_the_model_become_tags(tagger):
    said = _said(tagger, artist=0.1)

    assert [item["tag"] for item in said["general_tags"]] == ["1girl"]
    assert [item["tag"] for item in said["character_tags"]] == ["hatsune_miku"]
    assert [item["tag"] for item in said["copyright_tags"]] == ["vocaloid"]
    assert said["rating"] == "sensitive"
    assert "era_2023_2025" not in {item["tag"] for item in said["all_tags"]}


def test_an_artist_is_named_only_when_the_model_is_rather_sure(tagger):
    """At the general threshold most of its artist names were guesses."""
    unsure, sure = _said(tagger, artist=0.55), _said(tagger, artist=0.65)

    assert "wlop" not in {item["tag"] for item in unsure["all_tags"]}
    # Not among the stored scores either: a lower general threshold later would bring the guess back.
    assert "wlop" not in {item["tag"] for item in unsure.get("tag_scores", [])}
    assert {"tag": "wlop", "category": "artist"}.items() <= next(
        item for item in sure["general_tags"] if item["tag"] == "wlop"
    ).items()


def test_the_other_taggers_judge_artists_like_before():
    assert tagger_module.WD14Tagger._artist_threshold == 0.0
    assert [name for name, entry in TAGGER_MODELS.items() if entry.get("artist_threshold")] == [NAME]


def test_the_picture_is_handed_over_as_the_model_card_says():
    entry = TAGGER_MODELS[NAME]

    assert (entry["input_layout"], entry["input_normalization"], entry["image_size"]) == ("nchw", "imagenet", 448)
    assert (entry["resize_mode"], entry["pad_color"]) == ("letterbox", [255, 255, 255])
    assert entry["output_activation"] == "sigmoid" and entry["supports_rating"] is True
