"""POST /api/images/closest: what the Gallery shows after the last exact result."""

from __future__ import annotations

from pathlib import Path

import pytest
from PIL import Image

import database as db


@pytest.fixture
def pictures(test_client, tmp_path: Path) -> dict:
    """Four pictures with files on disk, by what they show."""

    def add(name: str, tags: list, prompt: str = "", generator: str = "comfyui") -> int:
        path = tmp_path / f"{name}.png"
        Image.new("RGB", (8, 8)).save(path)
        image_id = db.add_image(
            path=str(path), filename=path.name, prompt=prompt, generator=generator
        )
        db.add_tags(image_id, [{"tag": tag, "confidence": 0.9} for tag in tags])
        return image_id

    return {
        "girl with umbrella": add(
            "one", ["1girl", "umbrella", "rain"], "1girl, umbrella, rain"
        ),
        "umbrella": add("two", ["umbrella"], "an umbrella on the beach", "nai"),
        "girl": add("three", ["1girl"], "1girl, smile"),
        "cat": add("four", ["cat"], "a cat"),
    }


def closest(test_client, words: str, **body) -> dict:
    response = test_client.post("/api/images/closest", json={"words": words, **body})
    assert response.status_code == 200, response.text
    return response.json()


def test_the_best_match_comes_first_as_a_gallery_row(test_client, pictures):
    answer = closest(test_client, "雨中撑伞的女孩")

    assert answer["image_ids"][0] == pictures["girl with umbrella"]
    listed = test_client.get("/api/images?sort_by=name_asc").json()["images"]
    same = next(row for row in listed if row["id"] == pictures["girl with umbrella"])
    assert answer["images"][0].keys() == same.keys()
    assert answer["images"][0]["filename"] == "one.png"


def test_words_are_answered_with_what_they_were_read_as(test_client, pictures):
    answer = closest(test_client, "雨伞 女孩 zxqwv 饕餮")

    assert [(w["word"], w["known"], w["pictures"]) for w in answer["words"]] == [
        ("雨伞", True, 2),
        ("女孩", True, 2),
        ("zxqwv", True, 0),
        ("饕餮", False, 0),
    ]
    assert answer["words"][0]["tags"][0] == "umbrella"
    assert not any(word["nearest"] for word in answer["words"])
    # Only one picture has both words that any picture has.
    assert answer["complete"] == 1
    assert set(answer["image_ids"][1:]) == {pictures["umbrella"], pictures["girl"]}


def test_pictures_already_on_the_page_are_left_out(test_client, pictures):
    answer = closest(test_client, "umbrella", shown={"search": "umbrella on the beach"})

    assert answer["image_ids"] == [pictures["girl with umbrella"]]


def test_the_other_gallery_filters_still_count(test_client, pictures):
    answer = closest(test_client, "雨伞", filters={"generators": ["nai"]})

    assert answer["image_ids"] == [pictures["umbrella"]]


def test_every_source_is_counted_whichever_is_chosen(test_client, pictures):
    everywhere = closest(test_client, "雨伞")
    only_nai = closest(test_client, "雨伞", filters={"generators": ["nai"]})
    without_nai = closest(test_client, "雨伞", filters={"excludeGenerators": ["nai"]})

    assert everywhere["complete_by_generator"] == {"comfyui": 1, "nai": 1}
    assert only_nai["complete_by_generator"] == {"comfyui": 1, "nai": 1}
    assert (only_nai["complete"], without_nai["complete"]) == (1, 1)
    assert without_nai["image_ids"] == [pictures["girl with umbrella"]]


def test_a_later_page_goes_on_where_the_first_one_ended(test_client, pictures):
    whole = closest(test_client, "雨伞 女孩")
    second = closest(test_client, "雨伞 女孩", offset=1, limit=1)

    assert [row["id"] for row in whole["images"]] == whole["image_ids"]
    assert [row["id"] for row in second["images"]] == whole["image_ids"][1:2]
    assert second["image_ids"] == whole["image_ids"]


def test_a_picture_whose_file_is_gone_is_not_offered(test_client, pictures):
    Path(db.get_image_by_id(pictures["girl with umbrella"])["path"]).unlink()

    answer = closest(test_client, "雨伞 女孩")

    assert pictures["girl with umbrella"] not in answer["image_ids"]
    assert answer["complete"] == 0
    assert len(answer["images"]) == 2


def test_words_asked_not_to_have_are_marked(test_client, pictures):
    answer = closest(test_client, "girl without umbrella")

    assert [(w["word"], w["without"]) for w in answer["words"]] == [
        ("girl", False),
        ("umbrella", True),
    ]
    assert answer["image_ids"] == [pictures["girl"]]


def test_a_whole_prompt_can_be_pasted(test_client, pictures):
    prompt = "umbrella, " + ", ".join(f"someword{n}" for n in range(2000))

    answer = closest(test_client, prompt)

    assert answer["words"][0]["word"] == "umbrella"
    assert len(answer["words"]) + answer["left_out"] == 2001
    assert answer["left_out"] > 1900
    assert set(answer["image_ids"]) == {
        pictures["umbrella"],
        pictures["girl with umbrella"],
    }


def test_no_words_find_nothing(test_client, pictures):
    for words in ("", "  ", "the of a"):
        answer = closest(test_client, words)
        assert (answer["images"], answer["image_ids"], answer["complete"]) == (
            [],
            [],
            0,
        )


# --------------------------------------------- the model that looks at the pictures
@pytest.fixture
def looking(monkeypatch):
    """The model is there: it sees an umbrella on the picture of the cat, and looks at pictures when told to."""
    import numpy as np

    import siglip2
    from services import sight, sight_index
    from tests.test_sight_index import AtOnce, FakeEncoder

    class Encoder(FakeEncoder):
        def extract_style_vectors_and_identifications(self, items, *, priority=0):
            super().extract_style_vectors_and_identifications(items)
            axes = np.eye(siglip2.DIM, dtype=np.float32)
            return [(axes[0 if "four" in path else 1], None) for path, _ in items]

    index = sight_index.SightIndex(encoder=Encoder(), busy=lambda: [], tasks=AtOnce)
    monkeypatch.setattr(siglip2, "is_installed", lambda: True)
    monkeypatch.setattr(
        siglip2, "look_for", lambda text: np.eye(siglip2.DIM, dtype=np.float32)[0]
    )
    sight_index.set_sight_index(index)
    sight.release()
    yield index
    sight_index.set_sight_index(None)
    sight.release()


def test_without_the_model_the_answer_says_so_and_nothing_starts(test_client, pictures):
    answer = closest(test_client, "umbrella")

    assert answer["looking"] == {
        "installed": False,
        "download_mb": 658,
        "waiting": 0,
        "state": "idle",
        "took_part": False,
    }


def test_a_search_starts_looking_and_the_next_one_uses_it(
    test_client, pictures, looking, monkeypatch
):
    from services import closest_search

    monkeypatch.setattr(closest_search, "SHOWS_IT", 1.5)  # there are only four pictures
    first = closest(test_client, "umbrella")
    assert first["looking"]["took_part"] is False
    assert first["looking"]["waiting"] == 4
    assert pictures["cat"] not in first["image_ids"]

    second = closest(test_client, "umbrella")

    assert second["looking"] == {
        "installed": True,
        "download_mb": 658,
        "waiting": 0,
        "state": "idle",
        "took_part": True,
    }
    assert second["image_ids"][-1] == pictures["cat"]
    assert second["complete"] == first["complete"] == 2


def test_asking_how_far_it_is_starts_nothing(test_client, pictures, looking):
    for _ in range(2):
        answer = test_client.get("/api/images/closest/looking").json()
        assert answer == {
            "installed": True,
            "download_mb": 658,
            "waiting": 4,
            "state": "idle",
        }


def test_pause_and_go_on(test_client, pictures, looking, monkeypatch):
    calls = []
    monkeypatch.setattr(looking, "request_pause", lambda: calls.append("pause"))
    monkeypatch.setattr(looking, "request_resume", lambda: calls.append("resume"))

    assert test_client.post("/api/images/closest/looking/pause").status_code == 200
    answer = test_client.post("/api/images/closest/looking/resume").json()

    # Nothing was paused: "go on" starts it (also after the model failed).
    assert calls == ["pause", "resume"]
    assert answer["waiting"] == 0
