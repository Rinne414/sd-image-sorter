"""The job that shows every picture to the model: when it starts, stands back, pauses and gives up."""

from __future__ import annotations

import threading
import time
from pathlib import Path

import numpy as np
import pytest

import siglip2
from ai_runtime_guard import AiRuntimeBusyError
from library_context import reset_current_library_id, set_current_library_id
from services import sight_index
from services.sight_index import SightIndex
from tests.test_style_vector_service import _make_images


class FakeEncoder:
    """The surface of ``siglip2.PictureEncoder`` the job drives."""

    vector_only_batches = True

    def __init__(self, *, fail_with: Exception | None = None, on_batch=None):
        self.fail_with = fail_with
        self.on_batch = on_batch
        self.seen: list[str] = []
        self.releases = 0

    def release(self):
        self.releases += 1

    def prepare_style_input(self, image):
        return np.zeros((3, 4, 4), dtype=np.float32)

    def extract_style_vectors_and_identifications(self, items, *, priority=0):
        if self.on_batch is not None:
            self.on_batch(self)
        if self.fail_with is not None:
            raise self.fail_with
        self.seen += [Path(path).name for path, _picture in items]
        return [(np.ones(siglip2.DIM, dtype=np.float32), None) for _ in items]


class AtOnce:
    """Runs the job inside ``start()``."""

    @staticmethod
    def add_task(work, *args):
        work(*args)


@pytest.fixture(autouse=True)
def model(monkeypatch):
    monkeypatch.setattr(siglip2, "is_installed", lambda: True)
    monkeypatch.setattr(sight_index, "_ASK_AGAIN_SECONDS", 0.01)


def index_of(encoder, *, busy=lambda: [], tasks=AtOnce) -> SightIndex:
    return SightIndex(encoder=encoder, busy=busy, tasks=tasks)


def looked_at(db) -> list[int]:
    with db.get_db() as conn:
        rows = conn.execute(
            "SELECT image_id FROM image_style_vectors WHERE space = 'siglip2' "
            "AND model_version = ? ORDER BY image_id",
            (siglip2.MODEL_VERSION,),
        )
        return [row[0] for row in rows]


def until(condition, seconds: float = 10.0) -> None:
    end = time.monotonic() + seconds
    while not condition():
        assert time.monotonic() < end, "it did not come to that"
        time.sleep(0.01)


def test_it_looks_at_every_picture_once_and_gives_the_memory_back(test_db, tmp_path):
    ids = _make_images(test_db, tmp_path, 10)
    encoder = FakeEncoder()
    index = index_of(encoder)
    assert index.status()["waiting"] == 10

    index.start()

    assert looked_at(test_db) == ids
    assert index.status() == {
        "installed": True,
        "download_mb": 658,
        "waiting": 0,
        "state": "idle",
    }
    assert encoder.releases == 1
    index.start()
    assert len(encoder.seen) == 10


def test_without_the_model_nothing_starts(test_db, tmp_path, monkeypatch):
    _make_images(test_db, tmp_path, 2)
    monkeypatch.setattr(siglip2, "is_installed", lambda: False)
    encoder = FakeEncoder()
    index = index_of(encoder)

    index.start()
    index.start(again=True)

    assert (encoder.seen, looked_at(test_db)) == ([], [])
    status = index.status()
    assert (status["installed"], status["waiting"], status["state"]) == (
        False,
        0,
        "idle",
    )


def test_a_picture_that_is_gone_is_passed_over_and_stays_in_the_library(
    test_db, tmp_path
):
    ids = _make_images(test_db, tmp_path, 3)
    Path(test_db.get_image_by_id(ids[1])["path"]).unlink()  # or its drive is off
    index = index_of(FakeEncoder())

    index.start()

    assert looked_at(test_db) == [ids[0], ids[2]]
    assert test_db.get_image_by_id(ids[1])["is_readable"] == 1
    status = index.status()
    assert (status["waiting"], status["state"]) == (0, "idle")


def test_a_picture_that_did_not_open_is_tried_again_later(
    test_db, tmp_path, monkeypatch
):
    ids = _make_images(test_db, tmp_path, 1)
    path = Path(test_db.get_image_by_id(ids[0])["path"])
    picture = path.read_bytes()
    path.unlink()
    encoder = FakeEncoder()
    index = index_of(encoder)
    index.start()
    path.write_bytes(picture)
    index.start()
    assert encoder.seen == []

    monkeypatch.setattr(sight_index, "_TRY_AGAIN_SECONDS", 0.0)
    index.start()

    assert looked_at(test_db) == ids


def test_videos_are_not_waited_for(test_db, tmp_path):
    ids = _make_images(test_db, tmp_path, 2)
    with test_db.get_db() as conn:
        conn.execute(
            "UPDATE images SET path = path || '.mp4' WHERE id = ?", (ids[0],)
        )
    index = index_of(FakeEncoder())
    assert index.status()["waiting"] == 1

    index.start()

    assert looked_at(test_db) == [ids[1]]


def test_a_pause_holds_it_until_it_is_told_to_go_on(test_db, tmp_path):
    _make_images(test_db, tmp_path, 20)
    first_batch, go = threading.Event(), threading.Event()

    def on_batch(_encoder):
        first_batch.set()
        go.wait(10)

    encoder = FakeEncoder(on_batch=on_batch)
    index = index_of(encoder, tasks=sight_index._OwnThread)
    index.start()
    assert first_batch.wait(10)
    assert index.status()["state"] == "running"

    assert index.request_pause() is True
    go.set()
    # The batch at hand is written down first; then nothing more is looked at.
    until(lambda: (index.status()["state"], index.status()["waiting"]) == ("paused", 12))
    time.sleep(0.2)
    assert len(encoder.seen) == 8
    index.start()  # a search does not undo the pause
    assert index.status()["state"] == "paused"

    assert index.request_resume() is True
    until(lambda: index.status()["state"] == "idle")
    assert len(encoder.seen) == 20


def test_it_stands_back_while_something_the_user_started_runs(test_db, tmp_path):
    _make_images(test_db, tmp_path, 3)
    jobs = ["tagging"]
    encoder = FakeEncoder()
    index = index_of(encoder, busy=lambda: jobs, tasks=sight_index._OwnThread)

    index.start()
    until(lambda: index.status()["state"] == "waiting")
    assert encoder.seen == []

    jobs.clear()
    until(lambda: index.status()["state"] == "idle")
    assert len(encoder.seen) == 3


def test_its_own_work_and_a_search_are_not_the_user_s_jobs():
    from ai_runtime_guard import exclusive_ai_runtime
    from services.busy_jobs import _ai_runtime_jobs

    with exclusive_ai_runtime("siglip2-pictures"):
        assert _ai_runtime_jobs() == []
    with exclusive_ai_runtime("clip-text-inference"):
        assert _ai_runtime_jobs() == ["ai"]


def test_a_model_that_fails_stops_it_until_it_is_asked_to_try_again(test_db, tmp_path):
    ids = _make_images(test_db, tmp_path, 10)
    encoder = FakeEncoder(fail_with=RuntimeError("the file is damaged"))
    index = index_of(encoder)

    index.start()
    status = index.status()
    assert (status["state"], status["waiting"]) == ("stopped", 10)

    encoder.fail_with = None
    index.start()
    assert encoder.seen == []
    index.start(again=True)
    assert looked_at(test_db) == ids
    assert index.status()["state"] == "idle"


def test_it_tries_again_while_another_program_keeps_the_model_from_running(
    test_db, tmp_path
):
    ids = _make_images(test_db, tmp_path, 2)
    refusals = [AiRuntimeBusyError("busy"), AiRuntimeBusyError("busy")]

    def on_batch(encoder):
        encoder.fail_with = refusals.pop() if refusals else None

    index = index_of(FakeEncoder(on_batch=on_batch))
    index.start()

    assert looked_at(test_db) == ids


def test_a_search_in_another_library_comes_before_the_rest_of_this_one(
    test_db, tmp_path
):
    ids = _make_images(test_db, tmp_path, 20)
    with test_db.get_db() as conn:
        conn.execute("UPDATE images SET library_id = 'other' WHERE id > ?", (ids[15],))
    first_batch, go = threading.Event(), threading.Event()

    def on_batch(_encoder):
        first_batch.set()
        go.wait(10)

    index = index_of(FakeEncoder(on_batch=on_batch), tasks=sight_index._OwnThread)
    index.start()
    assert first_batch.wait(10)

    token = set_current_library_id("other")
    try:
        index.start()
        go.set()
        until(lambda: index.status()["waiting"] == 0)
    finally:
        reset_current_library_id(token)
    until(lambda: index.status()["state"] == "idle")

    assert looked_at(test_db) == [*ids[:8], *ids[16:]]
    assert index.status()["waiting"] == 8
