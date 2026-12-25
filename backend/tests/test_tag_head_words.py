"""What a tag names stands at its end, and that says which kind of tag it is."""

import pytest

from tag_rules import categorize_tag
from tag_vocab.head_words import HEAD_WORDS, category_of_head


@pytest.mark.parametrize(
    "tag, category",
    [
        ("stained_glass", "background"),
        ("blue_butterfly", "background"),
        ("bass_guitar", "background"),
        ("birthday_cake", "background"),
        ("fur_hat", "outfit"),
        ("crotchless_panties", "outfit"),
        ("heart_choker", "outfit"),
        ("green_male_underwear", "outfit"),
        ("cheek_poking", "action"),
        ("flying_kick", "action"),
        ("fishing", "action"),
        ("two-finger_salute", "pose"),
        ("leg_lock", "pose"),
        ("squinting", "expression"),
        ("mechanical_spine", "body"),
        ("samurai", "character"),
        ("vignetting", "style"),
        ("song_name", "meta"),
        ("bad_proportions", "quality"),
    ],
)
def test_the_last_word_says_the_kind(tag, category):
    assert categorize_tag(tag) == category
    assert categorize_tag(tag.replace("_", " ")) == category


@pytest.mark.parametrize(
    "tag, category",
    [
        ("holding_umbrella", "action"),
        ("hand_on_own_hat", "pose"),
        ("cat_ears", "body"),
        ("naked_towel", "outfit"),
        ("glowing_eyes", "body"),
    ],
)
def test_what_happens_or_belongs_to_a_body_is_not_named_by_its_last_word(tag, category):
    assert category_of_head(tag) is None
    assert categorize_tag(tag) == category


def test_a_name_with_its_series_is_left_to_the_lists_of_names():
    assert category_of_head("umbrella_(object)") is None


def test_one_and_many_are_the_same_kind():
    assert category_of_head("pink_tulip") == category_of_head("pink_tulips") == "background"


def test_no_word_is_given_two_kinds():
    from tag_vocab import head_words

    words = [word for tags in head_words._BY_CATEGORY.values() for word in tags.split()]
    assert sorted(words) == sorted(HEAD_WORDS)
