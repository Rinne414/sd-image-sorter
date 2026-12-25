"""Prompt Lab's Randomize: what is drawn fits together (one person, their own hair, nothing against what is locked).

It used to draw one to three tags evenly from every kind, so a prompt said
"6+boys, no_humans, solo" and wore a bikini over a kimono.
"""

from __future__ import annotations

from typing import Any, Dict, List

import pytest

import tag_rules
from prompt_generator import PromptGenerator

EVERYTHING = {
    kind: "random"
    for kind in ("character", "outfit", "pose", "expression", "body", "action", "angle", "background", "style")
}


@pytest.fixture
def generator(monkeypatch) -> PromptGenerator:
    monkeypatch.setattr(tag_rules, "_storyaura_character_tags", {"hatsune_miku", "frieren"})
    generator = PromptGenerator()
    generator._tag_pool = {
        "character": [
            {"tag": tag, "count": count, "category": "character"}
            for tag, count in (
                ("solo", 900), ("1girl", 800), ("no_humans", 90), ("6+boys", 50), ("fox_girl", 40),
                ("hatsune_miku", 30), ("1boy", 20), ("frieren", 1),
            )
        ],
        "action": [{"tag": "holding_sword", "count": 3, "category": "action"}],
        "background": [{"tag": "outdoors", "count": 3, "category": "background"}],
    }
    return generator


def _draw(generator: PromptGenerator, seed: int, **extra: Any) -> Dict[str, List[str]]:
    result = generator.generate({
        **EVERYTHING, "count_tag": "library", "quality_preset": "none", "include_negative": False, "seed": seed, **extra,
    })
    by_kind: Dict[str, List[str]] = {}
    for entry in result["tags_used"]:
        by_kind.setdefault(entry["category"], []).append(entry["tag"])
    return by_kind


def test_a_random_character_is_a_name_and_the_common_one_comes_more_often(generator):
    names = [_draw(generator, seed)["character"] for seed in range(60)]

    assert {name for drawn in names for name in drawn} <= {"hatsune_miku", "frieren"}
    assert all(len(drawn) == 1 for drawn in names)
    assert names.count(["hatsune_miku"]) > names.count(["frieren"])


def test_one_person_is_said_once_and_as_the_library_mostly_has_them(generator):
    assert _draw(generator, 1)["meta"] == ["1girl", "solo"]

    generator._tag_pool["character"] = [{"tag": "1boy", "count": 9, "category": "character"}]
    drawn = _draw(generator, 1)

    assert drawn["meta"] == ["1boy", "solo"]
    assert "character" not in drawn, "a library without names draws none"


def test_somebody_drawn_by_name_keeps_their_own_hair(generator):
    assert "body" not in _draw(generator, 2)
    assert _draw(generator, 2, character="none")["body"]
    # The same for the one who is locked.
    assert "body" not in _draw(generator, 2, character="none", kept_tags=["hatsune miku"])


def test_a_boy_gets_no_breast_size(generator):
    generator._tag_pool["character"] = [{"tag": "1boy", "count": 9, "category": "character"}]
    drawn = [tag for seed in range(80) for tag in _draw(generator, seed)["body"]]

    assert any(tag.endswith("_hair") for tag in drawn)
    assert not [tag for tag in drawn if "breasts" in tag or "chest" in tag]


def test_nothing_is_drawn_against_or_again_what_is_kept(generator):
    for seed in range(20):
        drawn = _draw(generator, seed, kept_tags=["2girls", "outdoors"])
        assert "solo" not in drawn.get("meta", [])
        assert "background" not in drawn


def test_what_is_drawn_never_contradicts_itself(generator):
    generator._tag_pool["style"] = [
        {"tag": tag, "count": 5, "category": "style"} for tag in ("monochrome", "sketch")
    ]
    for seed in range(300):
        result = generator.generate({**EVERYTHING, "quality_preset": "none", "seed": seed})
        words = {entry["tag"] for entry in result["tags_used"]}
        assert not result["warnings"], (seed, result["positive_prompt"], result["warnings"])
        assert not ({"sundress"} & words and {"shorts", "t-shirt"} & words)
        assert not ({"upper_body", "close-up"} & words and {"squatting", "kneeling", "walking"} & words)


@pytest.mark.parametrize("kept", ["from_behind", "facing_away"])
def test_a_back_has_no_face(generator, kept):
    for seed in range(150):
        drawn = _draw(generator, seed, kept_tags=[kept])
        assert not drawn.get("expression"), (seed, drawn["expression"])
        assert not [tag for tag in drawn.get("body", []) if tag.endswith("_eyes")], seed


def test_a_picture_without_colours_names_none(generator):
    colours = {"blue", "red", "green", "brown", "purple", "yellow", "golden", "pink", "orange", "blonde"}
    for seed in range(150):
        drawn = _draw(generator, seed, character="none", kept_tags=["monochrome"])
        assert not [tag for tag in drawn.get("body", []) if tag.split("_")[0] in colours], (seed, drawn["body"])


def test_a_random_background_is_a_place_and_not_a_thing(generator):
    generator._tag_pool["background"] = [
        {"tag": tag, "count": count, "category": "background"}
        for tag, count in (("beer", 900), ("lantern", 500), ("beach", 2), ("pink_background", 2))
    ]

    drawn = {_draw(generator, seed)["background"][0] for seed in range(40)}

    assert drawn == {"beach", "pink_background"}


def test_a_kind_somebody_ruled_out_stays_out_for_a_boy_too(generator):
    generator._user_exclusion_rules = [
        {"name": "no looks", "conditions": [{"tag": "1boy"}], "targets": [{"category": "body"}]}
    ]

    drawn = _draw(generator, 3, count_tag="1boy", character="none")

    assert not [tag for tag in drawn.get("body", []) if tag.endswith("_eyes")]


def test_an_action_is_only_drawn_when_asked_for(generator):
    assert _draw(generator, 3)["action"] == ["holding_sword"]
    assert "action" not in _draw(generator, 3, action=None)
    assert "action" not in _draw(generator, 3, action="none")
