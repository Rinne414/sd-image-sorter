"""A search with commas: every piece must be found, each wherever it stands."""

from __future__ import annotations

import pytest


@pytest.fixture
def library(test_db):
    def add(name: str, prompt: str | None, **more) -> str:
        test_db.add_image(path=f"/p/{name}", filename=name, prompt=prompt, **more)
        return name

    add("both.png", "1girl, (red eyes:1.2), blue_hair")
    add("eyes.png", "1girl, red eyes")
    add("hair.png", "1girl, blue hair, <lora:hat_v2:0.8>")
    add("red eyes_12.png", "blue hair", checkpoint="NovaAnimeXL.safetensors")
    add("caption.png", None, sidecar_caption="blue_hair, red_eyes")
    add("note.png", "red eyes")
    note_id = test_db.get_filtered_image_ids(search_query="note.png")[0]
    with test_db.get_db() as conn:
        conn.execute(
            "UPDATE images SET note = 'Blue hair, for the cover' WHERE id = ?",
            (note_id,),
        )
    return test_db


def found(library, text: str) -> list:
    page = library.get_images_paginated(search_query=text, sort_by="name_asc", limit=50)
    names = [image["filename"] for image in page["images"]]
    count = library.get_filtered_image_count(search_query=text)
    ids = library.get_filtered_image_ids(search_query=text)
    assert (page["total"], len(ids)) == (count, count) == (len(names), len(names))
    return names


def test_every_piece_must_be_there(library):
    assert found(library, "red eyes, blue hair") == [
        "both.png",
        "caption.png",
        "note.png",  # one stands in the prompt, the other in the note
        "red eyes_12.png",  # one is in the file name
    ]
    assert found(library, "blue hair, red eyes, 1girl") == ["both.png"]


def test_a_piece_nothing_has_finds_nothing(library):
    assert "eyes.png" in found(library, "red eyes")
    assert found(library, "red eyes, xyzzyq") == []
    assert found(library, "red eyes, without glasses") == []


def test_a_piece_can_be_the_model(library):
    assert found(library, "novaanimexl, blue hair") == ["red eyes_12.png"]


def test_a_pasted_prompt_finds_its_picture(library):
    prompt = "1girl, blue hair, <lora:hat_v2:0.8>, "
    pieces = [f"thing number {n}" for n in range(400)]
    library.add_image(path="/p/long.png", filename="long.png", prompt=", ".join(pieces))

    # A LoRA tag, a single letter and an empty piece say nothing beside the others.
    assert found(library, prompt) == ["both.png", "hair.png"]
    assert found(library, "a, 1girl,, blue hair,") == ["both.png", "hair.png"]
    assert found(library, ", ".join(pieces)) == ["long.png"]


def test_the_line_breaks_of_a_pasted_prompt_do_not_matter(library):
    prompt = "1girl, solo\nstanding in  the rain,\r\n\r\nneon lights\tat night, (a cat:1.2)\nasleep"
    library.add_image(path="/p/lines.png", filename="lines.png", prompt=prompt)
    library.add_image(
        path="/p/other.png", filename="other.png", prompt="solo, standing in the rain"
    )
    pasted = " ".join(prompt.split())  # what the search box makes of it

    assert found(library, pasted) == ["lines.png"]
    assert found(library, prompt) == ["lines.png"]
    assert found(library, "solo standing") == ["lines.png"]
    assert found(library, "standing in the rain") == ["lines.png", "other.png"]
    assert found(library, "solo in the rain") == []


def test_words_in_a_note_or_caption_may_be_parted_by_a_line_break(library):
    library.add_image(
        path="/p/story.png",
        filename="story.png",
        prompt=None,
        sidecar_caption="A girl waits\nfor the last\n\ntrain.",
    )

    assert found(library, "waits for the last train") == ["story.png"]
    assert found(library, "waits for a train") == []


def test_a_name_with_brackets_is_found_with_and_without_backslashes(library):
    library.add_image(
        path="/p/one.png", filename="one.png", prompt=r"1girl, hatsune_miku \(vocaloid\), smile"
    )
    library.add_image(
        path="/p/two.png", filename="two.png", prompt="hatsune miku (vocaloid), smile"
    )
    library.add_image(
        path="/p/three.png", filename="three.png", prompt="hatsune miku, vocaloid, smile"
    )

    for text in (
        "hatsune miku (vocaloid)",
        r"hatsune miku \(vocaloid\)",
        r"hatsune_miku_\(vocaloid\)",
        r"smile, hatsune miku \(vocaloid\)",
        "miku (voca",
    ):
        assert found(library, text) == ["one.png", "two.png"], text
    assert found(library, "miku, vocaloid") == ["one.png", "three.png", "two.png"]


def test_an_exact_prompt_term_with_a_backslash_finds_its_picture(library):
    library.add_image(path="/p/one.png", filename="one.png", prompt=r"rin \(artist\), smile")
    term = ["rin \\(artist\\"]  # how the prompt list names it: the last bracket is cut off

    assert library.get_filtered_image_count(prompt_terms=term) == 1


def test_the_words_inside_the_tags_of_a_structured_prompt_are_found(library):
    prompt = "<character 1>\n<n>kal'tsit \\(arknights\\)</n>\n<look>green_eyes, grey hair</look>"
    library.add_image(path="/p/tags.png", filename="tags.png", prompt=prompt)

    assert found(library, "kal'tsit (arknights)") == ["tags.png"]
    assert found(library, "grey hair, green eyes") == ["tags.png"]
    assert found(library, " ".join(prompt.split())) == ["tags.png"]
    assert found(library, "<look>grey hair</look> <n>amiya</n>") == []


def test_a_backslash_inside_a_word_is_looked_up_as_it_was_typed(library):
    prompt = r'poster, a sign that reads \"open\"late\" at night'
    library.add_image(path="/p/sign.png", filename="sign.png", prompt=prompt)

    assert found(library, prompt) == ["sign.png"]
    assert found(library, "at night, a sign that reads") == ["sign.png"]


def test_signs_that_mean_something_to_the_database_are_plain_signs(library):
    library.add_image(path="/p/odd.png", filename="odd.png", prompt="50% off\\n, a_b, ((x))")

    assert found(library, "\\") == ["odd.png"]
    assert found(library, "50%") == ["odd.png"]
    assert found(library, "5%f") == []


def test_a_search_without_a_comma_is_one_piece(library):
    assert found(library, "red eyes_1") == ["red eyes_12.png"]
    assert found(library, "red eyes blue hair") == []
    assert found(library, "eyes") == [
        "both.png",
        "caption.png",
        "eyes.png",
        "note.png",
        "red eyes_12.png",
    ]


def test_the_order_and_a_piece_typed_twice_change_nothing(library):
    once = found(library, "blue hair, red eyes")

    assert found(library, "red eyes, blue hair, Red_Eyes") == once
