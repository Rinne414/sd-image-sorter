"""A word of a prompt is found however it is written, and every number says the same.

The page that lists the pictures, the count beside it, "select all", a run into a
folder and what is left out ask one question: is this word in the prompt? The
count once answered it more loosely: 54 pictures were announced for "smile" and 52
were copied, the other two said only "slight smile".
"""

from __future__ import annotations

import time

import pytest

import database as db
from prompt_words import extract_prompt_tokens, has_prompt_word, plain_prompt_words, prompt_pieces

SMILES = [
    "1girl, smile, solo",
    "1girl, (smile:1.2), solo",
    "((smile)), solo",
    "{{smile}}, solo",
    "[smile], solo",
    "1.2::smile::, solo",
    "::0.85::smile, solo::",
    "best quality\nsmile, solo",
    "smile\r\n\r\n1girl",
    "1girl |smile |solo",
    "Smile , solo",
]
NO_SMILES = [
    "slight smile, solo",
    "smile face, solo",
    "-1::smile::, solo",
    "-0.5::frown, smile::, solo",
    "1girl, solo",
    "<lora:smile:1>, solo",
]


@pytest.mark.parametrize("prompt", SMILES)
def test_every_way_of_writing_a_word_is_read(prompt):
    assert "smile" in extract_prompt_tokens(prompt)
    assert has_prompt_word(prompt, "smile")


@pytest.mark.parametrize("prompt", NO_SMILES)
def test_a_part_of_a_word_or_a_word_kept_out_is_not_the_word(prompt):
    assert "smile" not in plain_prompt_words(prompt)
    assert not has_prompt_word(prompt, "smile")


@pytest.mark.parametrize("written", [r"fate \(series\)", "fate (series)", r"(fate \(series\):1.1)", "1.3::fate (series)::"])
@pytest.mark.parametrize("asked", ["fate (series)", r"fate \(series\)", "Fate_(series)"])
def test_the_brackets_of_a_name_belong_to_it(written, asked):
    assert has_prompt_word(f"1girl, {written}, solo", asked)


def test_a_word_as_it_stands_in_the_list_of_words_still_finds_its_pictures():
    """The list also offers what stands between two commas, with its weight."""
    assert has_prompt_word("1.20::year 2026, solo::", "1.20::year 2026")
    assert not has_prompt_word("1.10::year 2026, solo::", "1.20::year 2026")


@pytest.mark.parametrize("prompt", [*SMILES, *NO_SMILES, "", "a:1.2:1.3, (((, ::, 1.2::", r"\(o_o\), :d, ;)"])
def test_the_quick_answer_is_the_answer(prompt):
    tokens = extract_prompt_tokens(prompt)
    for word in {"smile", "solo", "1girl", "slight smile", "best quality", ":d", *tokens}:
        assert has_prompt_word(prompt, word) == (word in tokens), word


def test_a_crafted_prompt_takes_no_time():
    started = time.perf_counter()
    for text in ("(" * 40000, "1" * 40000, "-1" * 20000, "-1::" * 10000, "::" * 20000, " " * 40000 + "x", ")" * 40000 + "a"):
        extract_prompt_tokens(text)
        has_prompt_word(text, "smile")
    assert time.perf_counter() - started < 2


@pytest.fixture
def library(test_db):
    """A picture per prompt, one with the word in its caption, one in a character's own prompt."""
    ids = {}
    for index, prompt in enumerate([*SMILES, *NO_SMILES]):
        ids[prompt] = db.add_image(path=f"/words/{index}.png", filename=f"{index}.png", prompt=prompt, metadata_json="{}")
    caption = db.add_image(path="/words/caption.png", filename="caption.png", metadata_json="{}")
    with db.get_db() as conn:
        conn.execute("UPDATE images SET sidecar_caption = 'a room, smile' WHERE id = ?", (caption,))
    character = db.add_image(
        path="/words/character.png", filename="character.png", prompt="two people",
        metadata_json='{"_parsed": {"character_prompt_text": "girl, 1.1::smile::"}}',
    )
    return {"with": {*(ids[prompt] for prompt in SMILES), caption, character}, "without": {ids[prompt] for prompt in NO_SMILES}}


def test_page_count_selection_and_exclusion_agree(library):
    asked = {"prompt_terms": ["smile"]}
    page = db.get_images_paginated(**asked, limit=500)

    assert {image["id"] for image in page["images"]} == library["with"]
    assert set(db.get_filtered_image_ids(**asked)) == library["with"]
    assert page["total"] == db.get_filtered_image_count(**asked) == len(library["with"])
    assert sum(db.get_filtered_generator_counts(**asked).values()) == len(library["with"])

    left = {"exclude_prompts": ["smile"]}
    assert set(db.get_filtered_image_ids(**left)) == library["without"]
    assert db.get_filtered_image_count(**left) == len(library["without"])


def test_pictures_read_before_the_plain_words_were_kept_are_found_too(library):
    """Their list of words holds only what stands between two commas."""
    with db.get_db() as conn:
        for image_id, prompt in conn.execute("SELECT id, prompt FROM images WHERE prompt IS NOT NULL").fetchall():
            kept = [token for _written, token in prompt_pieces(prompt)]
            conn.execute(
                f"DELETE FROM image_prompt_tokens WHERE image_id = ? AND token NOT IN ({', '.join('?' * len(kept))})",
                (image_id, *kept),
            )
        written = {row[0] for row in conn.execute("SELECT token FROM image_prompt_tokens")}
    assert "1.2::smile::" in written and "best quality\nsmile" in written

    assert set(db.get_filtered_image_ids(prompt_terms=["smile"])) == library["with"]
    assert db.get_filtered_image_count(prompt_terms=["smile"]) == len(library["with"])
    assert set(db.get_filtered_image_ids(exclude_prompts=["smile"])) == library["without"]


def test_a_name_with_brackets_is_found_and_left_out(test_db):
    named = db.add_image(path="/words/named.png", filename="named.png", prompt=r"1girl, fate \(series\), solo", metadata_json="{}")
    other = db.add_image(path="/words/other.png", filename="other.png", prompt="1girl, fate, solo", metadata_json="{}")

    assert db.get_filtered_image_ids(prompt_terms=["fate (series)"]) == [named]
    assert db.get_filtered_image_count(prompt_terms=["fate (series)"]) == 1
    assert db.get_filtered_image_ids(exclude_prompts=["fate (series)"]) == [other]
