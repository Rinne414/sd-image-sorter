"""What a manual sort moved or copied can be taken back after it ended, like any other move."""

from __future__ import annotations

from pathlib import Path

import pytest
from PIL import Image

import db_sorted_marks as marks
import services.sorting_service as sorting_module
from services.sorting import move_journal


@pytest.fixture()
def sort_client(test_client, tmp_path, monkeypatch):
    monkeypatch.setattr(sorting_module, "SESSION_FILE", str(tmp_path / "sort.json"))
    monkeypatch.setattr(sorting_module, "LEGACY_SESSION_FILE", str(tmp_path / "old.json"))
    monkeypatch.setattr(move_journal, "journal_dir", lambda: tmp_path / "runs")
    test_client.delete("/api/sort/session")
    yield test_client
    test_client.delete("/api/sort/session")


def _library(db, tmp_path: Path, names: str) -> list[int]:
    folder = tmp_path / "library"
    folder.mkdir(exist_ok=True)
    ids = []
    for number, name in enumerate(names):
        path = folder / f"{name}.png"
        Image.new("RGB", (16, 16), (number * 40, 90, 120)).save(path)
        ids.append(db.add_image(path=str(path), filename=path.name, metadata_json="{}"))
    return ids


def _start(client, ids, tmp_path: Path, operation: str = "move", **more) -> None:
    folders = {key: str(tmp_path / "sorted" / key) for key in "wa"}
    answer = client.post(
        "/api/sort/start",
        json={"image_ids": ids, "mode": "slot", "operation_mode": operation, "folders": folders, **more},
    )
    assert answer.status_code == 200, answer.text


def _press(client, action: str, key: str | None = None) -> dict:
    answer = client.post("/api/sort/action", params={"action": action, **({"folder_key": key} if key else {})})
    assert answer.status_code == 200, answer.text
    assert not answer.json().get("error"), answer.json()
    return answer.json()


def _runs(client) -> list[dict]:
    return client.get("/api/batch-move/runs").json()["runs"]


def _undo(client, token: str) -> dict:
    answer = client.post("/api/batch-move/undo", json={"run_token": token})
    assert answer.status_code == 200, answer.text
    return client.get("/api/batch-move/progress").json()


def test_a_finished_sort_is_listed_and_taken_back_in_one_go(test_db, sort_client, tmp_path):
    ids = _library(test_db, tmp_path, "abcd")
    _start(sort_client, ids, tmp_path)
    _press(sort_client, "move", "w")
    _press(sort_client, "move", "a")
    # Taken back with its own undo and sent elsewhere: it counts once, for where it is.
    _press(sort_client, "undo")
    _press(sort_client, "move", "w")
    _press(sort_client, "skip")
    _press(sort_client, "move", "a")
    assert _runs(sort_client) == [], "an open sort goes back press by press"

    ended = sort_client.delete("/api/sort/session").json()

    assert (ended["status"], ended["moved"], ended["operation"]) == ("ok", 3, "move")
    (run,) = _runs(sort_client)
    assert (run["run_token"], run["operation"], run["files"], run["undone"]) == (ended["run_token"], "move", 3, False)
    assert [Path(folder).name for folder in run["folders"]] == ["w", "a"]
    assert Path(run["destination"]) == tmp_path / "sorted"

    done = _undo(sort_client, run["run_token"])

    assert (done["status"], done["moved"], done["errors"]) == ("done", 3, 0)
    assert sorted(path.name for path in (tmp_path / "library").iterdir()) == ["a.png", "b.png", "c.png", "d.png"]
    assert [Path(test_db.get_image_by_id(one)["path"]).parent.name for one in ids] == ["library"] * 4
    assert _runs(sort_client)[0]["undone"] is True
    # They are not "sorted already" any more: the next sort has all of them.
    _start(sort_client, ids, tmp_path, exclude_sorted=True)
    assert sort_client.get("/api/sort/current").json()["total"] == 4


def test_the_copies_of_a_sort_go_and_the_originals_stay(test_db, sort_client, tmp_path):
    ids = _library(test_db, tmp_path, "ab")
    _start(sort_client, ids, tmp_path, "copy")
    _press(sort_client, "move", "w")
    _press(sort_client, "move", "w")
    ended = sort_client.delete("/api/sort/session").json()
    assert len(list((tmp_path / "sorted" / "w").iterdir())) == 2

    done = _undo(sort_client, ended["run_token"])

    assert (done["moved"], done["errors"]) == (2, 0)
    assert list((tmp_path / "sorted" / "w").glob("*")) == []
    assert len(list((tmp_path / "library").iterdir())) == 2
    assert Path(_runs(sort_client)[0]["destination"]) == tmp_path / "sorted" / "w"


def test_a_sort_that_moved_nothing_leaves_no_run(test_db, sort_client, tmp_path):
    ids = _library(test_db, tmp_path, "ab")
    _start(sort_client, ids, tmp_path)
    _press(sort_client, "skip")
    _press(sort_client, "move", "w")
    _press(sort_client, "undo")

    assert sort_client.delete("/api/sort/session").json() == {"status": "ok"}
    assert sort_client.delete("/api/sort/session").json() == {"status": "ok"}
    assert _runs(sort_client) == []


def test_a_sort_that_another_one_replaces_can_be_taken_back_too(test_db, sort_client, tmp_path):
    ids = _library(test_db, tmp_path, "abc")
    _start(sort_client, ids, tmp_path)
    _press(sort_client, "move", "w")

    _start(sort_client, ids[1:], tmp_path, replace_existing=True)

    (run,) = _runs(sort_client)
    assert run["files"] == 1
    assert _undo(sort_client, run["run_token"])["moved"] == 1
    assert (tmp_path / "library" / "a.png").exists()


def test_a_copy_that_was_changed_during_the_sort_is_not_taken_away(test_db, sort_client, tmp_path):
    ids = _library(test_db, tmp_path, "ab")
    _start(sort_client, ids, tmp_path, "copy")
    _press(sort_client, "move", "w")
    _press(sort_client, "move", "w")
    (tmp_path / "sorted" / "w" / "a.png").write_bytes(b"painted over by hand")

    ended = sort_client.delete("/api/sort/session").json()

    assert ended["moved"] == 1
    _undo(sort_client, ended["run_token"])
    assert [path.name for path in (tmp_path / "sorted" / "w").iterdir()] == ["a.png"]


def test_the_undo_of_a_sort_leaves_the_mark_of_a_later_run(test_db, sort_client, tmp_path):
    ids = _library(test_db, tmp_path, "ab")
    _start(sort_client, ids, tmp_path, "copy")
    _press(sort_client, "move", "w")
    _press(sort_client, "move", "w")
    ended = sort_client.delete("/api/sort/session").json()
    later = {"image_ids": ids[:1], "destination_folder": str(tmp_path / "rule"), "operation": "copy"}
    assert sort_client.post("/api/batch-move", json=later).status_code == 200

    assert _undo(sort_client, ended["run_token"])["moved"] == 2

    assert marks.get_sorted_mark(ids[0])["source"] == marks.SOURCE_AUTO_SEPARATE
    assert marks.get_sorted_mark(ids[1]) is None
