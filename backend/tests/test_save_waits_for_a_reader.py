"""Saving over a picture waits for a program that is still reading it.

Windows answers "access denied" when the file to be replaced is open anywhere,
and the server itself opens it while it sends the picture or builds its
thumbnail: a save over the picture on the screen failed and asked the user to
close "another program". A file that may not be changed is still refused at once.
"""

from __future__ import annotations

import os
import stat
import threading
import time
from pathlib import Path

import pytest
from PIL import Image

from services import image_metadata_writer, replaced_files
from services.censor import output_io
from services.dataset_export import engine
from utils import atomic_staging, file_in_use

pytestmark = pytest.mark.skipif(
    os.name != "nt", reason="sharing violations exist only on Windows"
)

READER_HOLDS_SECONDS = 0.3


def _picture(tmp_path: Path) -> Path:
    path = tmp_path / "picture.png"
    Image.new("RGB", (16, 16), color="white").save(path)
    return path


def _publish(target: Path) -> None:
    staging = target.with_name("new.tmp")
    Image.new("RGB", (16, 16), color="red").save(staging, format="PNG")
    atomic_staging.publish_staging_file(staging, target)


def _save_edited(target: Path) -> None:
    image_metadata_writer.write_image_atomically(Image.new("RGB", (16, 16), color="red"), str(target), "PNG", {})


def _save_censored(target: Path) -> None:
    output_io._save_pillow_image_atomically(Image.new("RGB", (16, 16), color="red"), str(target), "PNG", {})


def _export_again(target: Path) -> None:
    staging = target.with_name("new.tmp")
    Image.new("RGB", (16, 16), color="red").save(staging, format="PNG")
    engine._publish_staged_row([(staging, target)])


def _make_room(target: Path) -> None:
    os.replace(replaced_files._make_room(target), target)
    Image.new("RGB", (16, 16), color="red").save(target)


@pytest.mark.parametrize("save", [_publish, _save_edited, _save_censored, _export_again, _make_room])
def test_a_save_waits_for_a_reader_to_finish(tmp_path: Path, save) -> None:
    target = _picture(tmp_path)
    handle = open(target, "rb")
    closer = threading.Timer(READER_HOLDS_SECONDS, handle.close)
    closer.start()

    try:
        save(target)
    finally:
        closer.join()

    with Image.open(target) as saved:
        assert saved.convert("RGB").getpixel((0, 0)) == (255, 0, 0)
    assert [path.name for path in tmp_path.iterdir()] == ["picture.png"]


def test_a_picture_held_past_the_wait_is_refused_and_stays_as_it_was(tmp_path: Path, monkeypatch) -> None:
    target = _picture(tmp_path)
    before = target.read_bytes()
    monkeypatch.setattr(file_in_use, "_SHARED_FILE_RETRY_DELAYS", (0.01, 0.01))

    with open(target, "rb"), pytest.raises(PermissionError):
        _save_edited(target)

    assert target.read_bytes() == before
    assert [path.name for path in tmp_path.iterdir()] == ["picture.png"]


def test_a_read_only_picture_is_refused_at_once(tmp_path: Path) -> None:
    target = _picture(tmp_path)
    os.chmod(target, stat.S_IREAD)
    begun = time.monotonic()

    try:
        with pytest.raises(PermissionError):
            _publish(target)
    finally:
        os.chmod(target, stat.S_IWRITE)

    assert time.monotonic() - begun < 1
