"""Pictures whose drive was away for a while come back by themselves.

A listing marks every row whose file it cannot find. Nothing took that mark off
again when the drive was plugged in later: the pictures stayed away, Find Moved
Files found nothing (it asks which files are missing now, and none was), and the
banner called the files deleted and offered to clear their records, tags, stars
and collections included, while every file lay where it always had.
"""

from __future__ import annotations

import os
from pathlib import Path

import pytest

NAMES = ("one.png", "two.png", "three.png")


@pytest.fixture
def unplugged(test_db, tmp_path):
    """Three pictures with work on them, listed once while their folder was away."""
    from services.image_service import ImageService

    folder = tmp_path / "drive" / "pictures"
    folder.mkdir(parents=True)
    ids = []
    for name in NAMES:
        (folder / name).write_bytes(b"png")
        ids.append(
            int(test_db.add_image(path=str(folder / name), filename=name, metadata_json="{}"))
        )
    test_db.add_tags(ids[0], [{"tag": "red_umbrella", "confidence": 0.9}])
    test_db.set_user_rating(ids[1], 4)
    service = ImageService()
    away = tmp_path / "away"
    os.rename(folder, away)
    assert service.get_images(limit=50)["images"] == []

    class Drive:
        def plug_in(self) -> None:
            os.rename(away, folder)

    drive = Drive()
    drive.folder, drive.ids, drive.service = folder, ids, service
    return drive


def _shown(service) -> list[int]:
    return sorted(int(row["id"]) for row in service.get_images(limit=50)["images"])


def test_they_are_back_as_soon_as_the_drive_is(unplugged, test_db):
    assert unplugged.service.summarize_missing_images()["total"] == 3
    unplugged.plug_in()

    summary = unplugged.service.summarize_missing_images()

    assert summary["returned"] == 3
    assert summary["total"] == 0
    assert _shown(unplugged.service) == sorted(unplugged.ids)
    assert test_db.get_image_by_id(unplugged.ids[0])["read_error"] is None
    assert [tag["tag"] for tag in test_db.get_image_tags(unplugged.ids[0])] == ["red_umbrella"]
    assert test_db.get_image_by_id(unplugged.ids[1])["user_rating"] == 4


def test_clearing_never_removes_a_picture_whose_file_is_there(unplugged, test_db):
    unplugged.plug_in()

    answer = unplugged.service.clear_missing_images()

    assert answer["removed"] == 0
    assert _shown(unplugged.service) == sorted(unplugged.ids)


def test_what_is_still_away_stays_marked(unplugged):
    unplugged.plug_in()
    Path(unplugged.folder / NAMES[2]).unlink()

    summary = unplugged.service.summarize_missing_images()

    assert (summary["returned"], summary["total"]) == (2, 1)
    assert _shown(unplugged.service) == sorted(unplugged.ids[:2])


def test_a_file_that_is_there_and_cannot_be_read_does_not_come_back(unplugged, test_db):
    unplugged.plug_in()
    test_db.mark_image_unreadable(unplugged.ids[0], "cannot identify image file")

    summary = unplugged.service.summarize_missing_images()

    assert (summary["returned"], summary["total"]) == (2, 1)
    assert "identify" in test_db.get_image_by_id(unplugged.ids[0])["read_error"]


def test_another_library_is_left_alone(unplugged, test_db):
    from db_libraries import create_library
    from library_context import in_library

    other = create_library("Other")["id"]
    unplugged.plug_in()

    with in_library(other):
        assert unplugged.service.summarize_missing_images()["returned"] == 0
