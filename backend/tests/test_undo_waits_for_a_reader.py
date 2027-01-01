"""Taking a move or copy back waits for a program that is still reading the file, and leaves one file, never two.

The page shows the moved pictures, so the server itself is often reading them
when Undo is pressed. ``shutil.move`` then copied the file to its old place,
could not remove the one it came from, and reported a failure: two files, and
every further Undo refused because "another file with that name is already
there" (seen in the browser tests on 2027-01-01).
"""

from __future__ import annotations

import os
import threading
from pathlib import Path

import pytest
from fastapi import BackgroundTasks

import services.sorting_service as ss
from utils import file_in_use

pytestmark = pytest.mark.skipif(
    os.name != "nt", reason="sharing violations exist only on Windows"
)

READER_HOLDS_SECONDS = 0.3


@pytest.fixture
def svc(tmp_path, monkeypatch):
    monkeypatch.setattr(ss, "SESSION_FILE", str(tmp_path / "session.json"), raising=False)
    monkeypatch.setattr(ss, "LEGACY_SESSION_FILE", str(tmp_path / "legacy.json"), raising=False)
    return ss.SortingService()


def _picture(test_db, tmp_path: Path) -> tuple[int, Path]:
    from PIL import Image

    path = tmp_path / "src" / "0.png"
    path.parent.mkdir()
    Image.new("RGB", (16, 16), color="white").save(path)
    return test_db.add_image(
        path=str(path), filename=path.name, generator="nai", metadata_json="{}"
    ), path


def _in_the_background(start) -> dict:
    tasks = BackgroundTasks()
    started = start(tasks)
    for task in tasks.tasks:
        task.func()
    return started


def _run(svc, image_id: int, dest: Path, operation: str) -> str:
    request = ss.BatchMoveRequest(
        image_ids=[image_id], destination_folder=str(dest), operation=operation
    )
    return _in_the_background(lambda tasks: svc.batch_move_images(request, tasks))["run_token"]


def _undo(svc, token: str) -> dict:
    request = ss.BatchMoveUndoRequest(run_token=token)
    _in_the_background(lambda tasks: svc.undo_batch_move(request, tasks))
    return svc.get_batch_move_progress()


def _read_for_a_moment(path: Path) -> threading.Timer:
    """Hold the file open the way the server does while it streams it."""
    handle = open(path, "rb")
    closer = threading.Timer(READER_HOLDS_SECONDS, handle.close)
    closer.start()
    return closer


@pytest.mark.parametrize("operation", ["move", "copy"])
def test_the_undo_of_a_run_waits_for_a_reader_to_finish(svc, test_db, tmp_path, operation) -> None:
    image_id, home = _picture(test_db, tmp_path)
    token = _run(svc, image_id, tmp_path / "dest", operation)
    there = tmp_path / "dest" / "0.png"
    assert there.exists()
    closer = _read_for_a_moment(there)

    try:
        progress = _undo(svc, token)
    finally:
        closer.join()

    assert progress["errors"] == 0, progress["recent_errors"]
    assert home.exists()
    assert not there.exists()
    assert Path(test_db.get_image_by_id(image_id)["path"]) == home


@pytest.mark.parametrize("operation", ["move", "copy"])
def test_the_undo_of_a_key_waits_for_a_reader_to_finish(svc, test_db, tmp_path, operation) -> None:
    image_id, home = _picture(test_db, tmp_path)
    (tmp_path / "dest").mkdir()
    done = svc._apply_file_operation(
        operation=operation, image_id=image_id,
        destination_folder=str(tmp_path / "dest"), source_path=str(home),
    )
    there = Path(done["new_path"])
    closer = _read_for_a_moment(there)

    try:
        svc._undo_file_operation({
            "action": operation, "operation": operation, "image_id": image_id,
            "original_path": str(home), "original_folder": str(home.parent),
            "new_path": str(there), "copied_image_id": None,
        })
    finally:
        closer.join()

    assert home.exists()
    assert not there.exists()


def test_a_file_held_past_the_wait_stays_one_file_and_the_next_undo_takes_it_back(
    svc, test_db, tmp_path, monkeypatch
) -> None:
    image_id, home = _picture(test_db, tmp_path)
    token = _run(svc, image_id, tmp_path / "dest", "move")
    there = tmp_path / "dest" / "0.png"
    monkeypatch.setattr(file_in_use, "_SHARED_FILE_RETRY_DELAYS", (0.01, 0.01))

    with open(there, "rb"):
        progress = _undo(svc, token)

    assert progress["errors"] == 1
    assert there.exists()
    assert not home.exists(), "a second file at the old place blocks every further undo"
    assert Path(test_db.get_image_by_id(image_id)["path"]) == there

    assert _undo(svc, token)["errors"] == 0
    assert home.exists()
    assert not there.exists()
