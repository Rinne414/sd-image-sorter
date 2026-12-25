"""A deleted collection comes back as it was: the same id, place, pictures and what was inside it."""

from __future__ import annotations

import os
from pathlib import Path

import pytest
from PIL import Image

import config
import db_collection_trash


@pytest.fixture(autouse=True)
def own_state(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "STATE_DIR", str(tmp_path / "state"))


def _make(client, name: str, parent_id: int | None = None) -> int:
    return client.post("/api/collections", json={"name": name, "parent_id": parent_id}).json()["id"]


def _pictures(client, folder: Path, *names: str) -> list[int]:
    """Real files: the gallery leaves out what is not on the disk."""
    for name in names:
        Image.new("RGB", (8, 8)).save(folder / f"{name}.png")
    return [client.test_db.add_image(path=str(folder / f"{name}.png"), filename=f"{name}.png") for name in names]


def _all(client) -> dict[int, dict]:
    return {row["id"]: row for row in client.get("/api/collections").json()["collections"]}


def _delete(client, collection_id: int) -> str:
    answer = client.delete(f"/api/collections/{collection_id}")
    assert answer.status_code == 200, answer.text
    return answer.json()["restore_id"]


def test_it_comes_back_with_its_pictures_in_their_order_and_what_was_inside(test_client, tmp_path):
    outer = _make(test_client, "Outer")
    middle = _make(test_client, "Middle", outer)
    inner = _make(test_client, "Inner", middle)
    one, two, three = _pictures(test_client, tmp_path, "one", "two", "three")
    for image_id in (three, one, two):
        test_client.post(f"/api/collections/{middle}/items", json={"image_id": image_id, "member": True})
    before = _all(test_client)

    token = _delete(test_client, middle)
    assert middle not in _all(test_client)
    assert _all(test_client)[inner]["parent_id"] == outer

    back = test_client.post(f"/api/collections/restore/{token}")
    assert back.json() == {"collection": {"id": middle, "name": "Middle"}}
    assert _all(test_client) == before
    listed = test_client.get(f"/api/images?collection_id={middle}&sort_by=set_order").json()["images"]
    assert [image["id"] for image in listed] == [three, one, two]


def test_it_comes_back_once(test_client):
    token = _delete(test_client, _make(test_client, "Once"))

    assert test_client.post(f"/api/collections/restore/{token}").status_code == 200
    again = test_client.post(f"/api/collections/restore/{token}")

    assert again.status_code == 404
    assert again.json()["error"] == "This collection cannot be brought back any more."


def test_the_deleted_ones_are_listed_until_they_are_back(test_client, tmp_path):
    filled, empty = _make(test_client, "Filled"), _make(test_client, "Empty")
    for image_id in _pictures(test_client, tmp_path, "one", "two"):
        test_client.post(f"/api/collections/{filled}/items", json={"image_id": image_id, "member": True})
    waiting = lambda: test_client.get("/api/collections/deleted").json()["collections"]  # noqa: E731
    assert waiting() == []

    first, second = _delete(test_client, filled), _delete(test_client, empty)
    folder = Path(config.STATE_DIR) / "collections-trash"
    os.utime(folder / f"{first}.json", (1000, 1000))
    (folder / f"{'f' * 32}.json").write_text("cut off", encoding="utf-8")
    assert [(each["restore_id"], each["name"], each["count"]) for each in waiting()] == [
        (second, "Empty", 0),
        (first, "Filled", 2),
    ]
    assert waiting()[1]["deleted_at"] == 1000

    test_client.post(f"/api/collections/restore/{second}")
    assert [each["name"] for each in waiting()] == ["Filled"]


def test_another_library_does_not_see_them(test_client, monkeypatch):
    _delete(test_client, _make(test_client, "Mine"))
    monkeypatch.setattr("library_context.get_current_library_id", lambda: "other")
    assert db_collection_trash.waiting() == []


def test_what_changed_meanwhile_stays_changed(test_client, tmp_path):
    outer = _make(test_client, "Outer")
    middle = _make(test_client, "Middle", outer)
    moved, stayed = _make(test_client, "Moved", middle), _make(test_client, "Stayed", middle)
    gone, here = _pictures(test_client, tmp_path, "gone", "here")
    test_client.post(f"/api/collections/{middle}/items/bulk", json={"image_ids": [gone, here]})
    token = _delete(test_client, middle)

    test_client.post(f"/api/collections/{moved}/move", json={"parent_id": None})
    test_client.post("/api/images/remove-selected", json={"image_ids": [gone]})
    twin = _make(test_client, "Middle")
    assert test_client.post(f"/api/collections/restore/{token}").status_code == 200

    rows = _all(test_client)
    assert (rows[middle]["parent_id"], rows[moved]["parent_id"], rows[stayed]["parent_id"]) == (outer, None, middle)
    assert rows[middle]["item_count"] == 1
    assert rows[twin]["slug"] != rows[middle]["slug"]


def test_without_its_place_it_stands_at_the_top(test_client):
    outer = _make(test_client, "Outer")
    middle = _make(test_client, "Middle", outer)
    token = _delete(test_client, middle)
    _delete(test_client, outer)

    test_client.post(f"/api/collections/restore/{token}")

    assert _all(test_client)[middle]["parent_id"] is None


def test_nothing_is_deleted_when_it_could_not_be_written_down(test_client, monkeypatch, tmp_path):
    wanted = _make(test_client, "Wanted")
    (tmp_path / "a-file").write_text("no folder")
    monkeypatch.setattr(config, "STATE_DIR", str(tmp_path / "a-file"))

    with pytest.raises(OSError):
        test_client.delete(f"/api/collections/{wanted}")

    assert wanted in _all(test_client)


def test_only_the_newest_wait(test_client, monkeypatch):
    monkeypatch.setattr(db_collection_trash, "KEPT", 2)
    tokens = [_delete(test_client, _make(test_client, f"Set {number}")) for number in range(3)]

    waiting = {each.stem for each in db_collection_trash._folder().glob("*.json")}

    assert len(waiting) == 2 and waiting < set(tokens)


@pytest.mark.parametrize("token", ["..%2F..%2Fimages", "0" * 32, "x"])
def test_a_token_that_names_nothing_is_refused(test_client, token):
    assert test_client.post(f"/api/collections/restore/{token}").status_code == 404
