"""The everyday tag names: the bundled file itself, and what is shown and found with it."""

from __future__ import annotations

import csv
import re

import pytest

from services import everyday_names, tag_suggest_service, tag_word_lookup, typed_words, word_meanings

KANA = re.compile("[\u3041-\u3096\u30a1-\u30fa]")


@pytest.fixture
def bundled_names():
    """The tables as they ship, loaded fresh and dropped again."""
    tag_suggest_service.reset_cache()
    yield
    tag_suggest_service.reset_cache()


def test_every_row_of_the_file_names_one_tag_in_chinese():
    with everyday_names.NAMES_CSV.open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))

    tags = [row["tag"] for row in rows]
    assert len(rows) > 4000
    assert len(tags) == len(set(tags))
    assert [t for t in tags if t != t.strip().lower().replace(" ", "_")] == []
    assert [r["tag"] for r in rows if not r["zh"] or KANA.search(r["zh"])] == []
    assert [r["tag"] for r in rows if any("," in value for value in r.values())] == []


@pytest.mark.parametrize(
    "typed, compared",
    [
        ("雨傘", "雨伞"),
        ("長髮", "长发"),
        ("看著觀眾", "看着观众"),
        ("Cat", "cat"),
        ("猫耳", "猫耳"),
    ],
)
def test_traditional_and_simplified_spellings_compare_equal(typed, compared):
    assert everyday_names.fold(typed) == compared


def test_the_shown_chinese_name_is_the_everyday_word(test_db, bundled_names):
    shown = {}
    for tag in ("umbrella", "cat_ears", "jellyfish"):
        hits = tag_suggest_service.suggest(q=tag)["suggestions"]
        shown[tag] = next(hit["zh"] for hit in hits if hit["tag"] == tag)

    assert shown == {"umbrella": "伞", "cat_ears": "猫耳", "jellyfish": "水母"}


def test_a_name_that_is_half_english_is_not_shown_but_still_found(test_db, bundled_names):
    def named(tag):
        hits = tag_suggest_service.suggest(q=tag)["suggestions"]
        return next(hit["zh"] for hit in hits if hit["tag"] == tag)

    assert named("exit_sign") == "出口标志"
    assert named("watson_cross") is None
    assert "watson_cross" in [
        hit["tag"] for hit in tag_suggest_service.suggest(q="watson十字")["suggestions"]
    ]


@pytest.mark.parametrize(
    "tag, name, is_half",
    [
        ("steaming_cup", "steaming杯子", True),
        ("trefoil", "trefoil（译名）", True),
        ("xbox_(original)", "初代Xbox", False),
        ("nemesis_(jishenkong_jihua)", "涅默Nemesis", False),
        ("ipad", "ipad", False),
        ("cat_ears", "猫耳", False),
    ],
)
def test_a_name_counts_as_half_english_when_a_word_of_the_tag_stands_in_it(tag, name, is_half):
    assert tag_suggest_service._is_half_translated(tag, name) is is_half


def test_typing_an_everyday_word_suggests_its_tag(test_db, bundled_names):
    for typed in ("雨伞", "雨傘"):
        tags = [s["tag"] for s in tag_suggest_service.suggest(q=typed)["suggestions"]]
        assert "umbrella" in tags, typed


def test_a_personal_translation_file_still_wins_and_keeps_the_everyday_words(
    test_db, tmp_path, monkeypatch, bundled_names
):
    own = tmp_path / "danbooru_zh.csv"
    own.write_text('umbrella,"我的伞,洋伞"\n', encoding="utf-8")
    monkeypatch.setattr(tag_suggest_service, "_zh_csv_paths", lambda: [own])
    tag_suggest_service.reset_cache()

    hits = tag_suggest_service.suggest(q="雨伞")["suggestions"]
    umbrella = next(hit for hit in hits if hit["tag"] == "umbrella")
    others = tag_suggest_service.suggest(q="jellyfish")["suggestions"]

    assert umbrella["zh"] == "我的伞"
    assert next(hit for hit in others if hit["tag"] == "jellyfish")["zh"] == "水母"


def test_everyday_words_typed_into_the_search_are_read_as_tags(test_db, bundled_names):
    found = tag_word_lookup.lookup(["雨伞", "雨傘", "火车", "水母"])

    assert {word: hit["tag"] for word, hit in found.items()} == {
        "雨伞": "umbrella",
        "雨傘": "umbrella",
        "火车": "train",
        "水母": "jellyfish",
    }


def test_a_place_is_not_read_as_a_thing_in_its_name(test_db, bundled_names):
    # 机 is a desk in Japanese, 车 a car: these places were read so while the list had no word for them.
    for typed, tag in (
        ("机场", "airport"),
        ("停车场", "parking_lot"),
        ("动物园", "zoo"),
        ("超市", "supermarket"),
        ("书店", "bookstore"),
        ("坐在列车里", "train_interior"),
    ):
        words = typed_words.split(typed, lambda _words: False, lambda _tag: True)
        assert tag in word_meanings.exact(words[-1].typed), typed


def test_clothes_in_a_colour_are_not_read_as_one_tag(test_db, bundled_names):
    """The Gallery would show the red dresses alone; the closest search has the jackets too."""
    found = tag_word_lookup.lookup(["红色衣服", "红衣", "黑色泳装", "红色连衣裙"])

    assert {word: hit["tag"] for word, hit in found.items()} == {
        "红色连衣裙": "red_dress"
    }


def test_the_tag_a_word_is_the_name_of_beats_one_that_only_also_uses_it(
    test_db, monkeypatch, bundled_names
):
    # 裙子 is the name of skirt and a second word for dress, which has more pictures.
    counts = {"skirt": 3, "dress": 50}
    monkeypatch.setattr(tag_word_lookup, "_library_counts", lambda tags: counts)

    assert tag_word_lookup.lookup(["裙子"]) == {"裙子": {"tag": "skirt", "pictures": 3}}


def test_a_word_goes_to_its_second_tag_when_the_library_has_none_of_the_first(
    test_db, monkeypatch, bundled_names
):
    monkeypatch.setattr(tag_word_lookup, "_library_counts", lambda tags: {"dress": 50})

    assert tag_word_lookup.lookup(["裙子"]) == {
        "裙子": {"tag": "dress", "pictures": 50}
    }
