"""The everyday-word search with the model that looks at the pictures: the order, and what it leaves alone."""

from __future__ import annotations

import numpy as np
import pytest

import siglip2
from db_style_vectors import upsert_style_vector
from library_context import reset_current_library_id, set_current_library_id
from services import closest_search, sight
from tests import test_closest_search

# Taken over by assignment: an import would count as redefined by every test's argument (ruff F811).
library = test_closest_search.library
names = test_closest_search.names


@pytest.fixture(autouse=True)
def nothing_kept():
    sight.release()
    yield
    sight.release()


def rank(query, ids, seen=None):
    """The search with a model that saw ``seen`` (picture -> standard deviations above average)."""
    return closest_search.rank(query, ids, look=(lambda _text: seen))


# ------------------------------------------------------------------- order
def test_pictures_with_the_same_words_come_in_the_order_of_how_they_look(library):
    ids = [library["plain girl"], library["another girl"]]

    assert rank("girl", ids, {ids[1]: 1.0, ids[0]: -1.0}).ids == ids[::-1]
    assert rank("girl", ids, {ids[1]: -1.0, ids[0]: 1.0}).ids == ids


def test_looking_never_makes_a_picture_complete_nor_puts_it_before_one_that_is(library):
    ids = list(library.values())
    both = library["umbrella in the rain"]
    seen = {library["rain only"]: 9.0, library["tree only"]: 9.0, both: -5.0}

    today = closest_search.rank("umbrella rain", ids)
    found = rank("umbrella rain", ids, seen)

    assert found.complete == today.complete
    assert set(found.ids[: found.complete]) == set(today.ids[: today.complete])
    assert both in found.ids[: found.complete]
    assert found.looked is True and today.looked is False


def test_a_picture_not_looked_at_yet_counts_as_an_average_one(library):
    better, unseen, worse = (
        library[name] for name in ("plain girl", "another girl", "reading under a tree")
    )

    found = rank("girl", [worse, unseen, better], {better: 0.5, worse: -0.5})

    assert found.ids == [better, unseen, worse]


def test_a_picture_without_any_of_the_words_comes_only_when_it_clearly_shows_them(
    library,
):
    ids = list(library.values())
    shows, nearly = library["tree only"], library["plain girl"]

    found = rank("umbrella", ids, {shows: 2.5, nearly: 2.49})

    assert shows in found.ids[found.complete :]
    assert nearly not in found.ids


def test_what_the_search_asks_not_to_have_does_not_come_however_it_looks(library):
    ids = list(library.values())

    found = rank("girl without umbrella", ids, dict.fromkeys(ids, 5.0))

    assert library["umbrella in the rain"] not in found.ids
    assert library["plain girl"] in found.ids


def test_what_is_looked_for_leaves_out_what_must_not_be_there(library):
    asked = []

    def look(text):
        asked.append(text)

    ids = list(library.values())
    closest_search.rank("a girl in the rain without umbrella", ids, look=look)
    closest_search.rank("下雨天的女孩", ids, look=look)
    closest_search.rank("без зонта", ids, look=look)

    assert asked == ["girl rain", "下雨天 女孩", "без зонта"]


def test_a_search_in_a_script_the_word_lists_do_not_know_finds_what_it_shows(library):
    ids = list(library.values())
    shows = library["rain only"]

    assert closest_search.rank("дождь", ids).ids == []
    found = rank("дождь", ids, {shows: 3.0})
    assert (found.ids, found.complete) == ([shows], 0)


@pytest.mark.parametrize(
    "query", ["umbrella rain", "女孩 看书", "girl without umbrella", "zxqwv", "的", ""]
)
def test_when_nothing_can_be_looked_for_the_answer_is_exactly_today_s(library, query):
    ids = list(library.values())
    assert rank(query, ids, None) == closest_search.rank(query, ids)


# -------------------------------------------------------------- the vectors
@pytest.fixture
def model(monkeypatch):
    """The model is there and answers the first axis for every text."""
    wanted = np.eye(siglip2.DIM, dtype=np.float32)[0]
    monkeypatch.setattr(siglip2, "is_installed", lambda: True)
    monkeypatch.setattr(siglip2, "look_for", lambda text: wanted)


def show(db, image_id: int, likeness: float) -> None:
    """Give a picture the vector that is ``likeness`` near to what is asked for."""
    vector = np.zeros(siglip2.DIM, dtype=np.float32)
    vector[:2] = likeness, np.sqrt(1 - likeness**2)
    with db.get_db() as conn:
        conn.execute(
            "UPDATE images SET content_fingerprint = 'f' WHERE id = ?", (image_id,)
        )
        assert upsert_style_vector(
            conn.cursor(),
            image_id=image_id,
            space=siglip2.SPACE,
            model_version=siglip2.MODEL_VERSION,
            content_fingerprint="f",
            vector=vector,
        )


def test_likeness_is_told_as_how_far_above_the_library_s_average(
    test_db, library, model
):
    ids = list(library.values())[:3]
    for image_id, likeness in zip(ids, (0.1, 0.2, 0.3)):
        show(test_db, image_id, likeness)

    seen = sight.look("umbrella")

    assert list(seen) == ids
    assert list(seen.values()) == pytest.approx([-1.2247, 0, 1.2247], abs=0.01)


def test_a_new_vector_counts_in_the_next_search(test_db, library, model):
    ids = list(library.values())
    show(test_db, ids[0], 0.1)
    assert list(sight.look("umbrella").values()) == [0.0]

    show(test_db, ids[1], 0.3)

    assert set(sight.look("umbrella")) == set(ids[:2])


def test_pictures_of_another_library_are_not_compared(test_db, library, model):
    ids = list(library.values())
    show(test_db, ids[0], 0.1)
    token = set_current_library_id("other")
    try:
        assert sight.look("umbrella") is None
    finally:
        reset_current_library_id(token)
    assert set(sight.look("umbrella")) == {ids[0]}


def test_without_the_model_nothing_is_looked_at_although_vectors_are_there(
    test_db, library, model, monkeypatch
):
    show(test_db, library["plain girl"], 0.3)
    monkeypatch.setattr(siglip2, "is_installed", lambda: False)
    monkeypatch.setattr(siglip2, "look_for", lambda text: pytest.fail("no model"))

    assert sight.look("umbrella") is None


def test_without_vectors_the_model_is_not_even_opened(library, model, monkeypatch):
    monkeypatch.setattr(siglip2, "look_for", lambda text: pytest.fail("no pictures"))

    assert sight.look("umbrella") is None


def test_a_model_that_fails_leaves_the_answer_to_the_words(
    test_db, library, model, monkeypatch
):
    ids = list(library.values())
    show(test_db, ids[0], 0.3)

    def broken(text):
        raise RuntimeError("the file is damaged")

    monkeypatch.setattr(siglip2, "look_for", broken)

    found = closest_search.rank("umbrella", ids, look=sight.look)
    assert found == closest_search.rank("umbrella", ids)


# ------------------------------------------------------- is somebody there?
def test_no_people_asks_the_model_about_what_no_tagger_looked_at(test_db):
    def add(name: str, *tags: str, prompt: str = "") -> int:
        image_id = test_db.add_image(
            path=f"/p/{name}.png", filename=f"{name}.png", prompt=prompt
        )
        test_db.add_tags(image_id, [{"tag": tag, "confidence": 0.9} for tag in tags])
        return image_id

    tagged_empty = add("a", "no_humans")
    tagged_girl = add("b", "1girl", "solo")
    plainly = add("c", prompt="1girl, night train")
    just_about = add("d")
    somebody = add("e", prompt="mountains, lake")
    unseen = add("f", prompt="lake")
    there = {
        tagged_empty: -2.0,
        tagged_girl: 1.0,
        plainly: 1.0,
        just_about: 0.0,
        somebody: -0.1,
    }
    ids = [unseen, somebody, just_about, plainly, tagged_girl, tagged_empty]

    found = closest_search.rank("no humans", ids, nobody=lambda: there)

    # The tagger's word stands; the prompt's does not against what the picture shows.
    assert set(found.ids[:2]) == {tagged_empty, plainly}
    assert found.ids[2:] == [just_about, unseen]
    assert found.looked is True


def test_the_model_is_not_asked_who_is_there_when_the_search_does_not_say_so(library):
    def nobody():
        raise AssertionError("asked")

    ids = list(library.values())
    closest_search.rank("girl without umbrella", ids, nobody=nobody)
    closest_search.rank("people", ids, nobody=nobody)


def test_who_is_there_comes_from_things_held_against_people(test_db, monkeypatch):
    axes = np.eye(siglip2.DIM, dtype=np.float32)
    monkeypatch.setattr(siglip2, "is_installed", lambda: True)
    monkeypatch.setattr(
        siglip2,
        "look_for",
        lambda text: axes[0 if text in sight._PEOPLE else 1],
    )
    girl, lake = (
        test_db.add_image(path=f"/p/{name}.png", filename=f"{name}.png", prompt="")
        for name in ("girl", "lake")
    )
    show(test_db, girl, 0.9)
    show(test_db, lake, 0.1)

    there = sight.nobody()

    assert there[girl] < 0 and there[lake] == 1.0
    monkeypatch.setattr(siglip2, "is_installed", lambda: False)
    assert sight.nobody() is None
