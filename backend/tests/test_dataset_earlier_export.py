"""The earlier export in a folder can go to the Recycle Bin before the next one.

Exporting a changed training set into the same folder left the old pictures and
their old captions beside the new ones, and a trainer read both. The confirm
named that and offered no way out. Only what the earlier export wrote itself
may go, never a file of the user's, and never past the Recycle Bin.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from PIL import Image

pytestmark = pytest.mark.usefixtures("authorize_legacy_dataset_exports")


@pytest.fixture
def bin_folder(tmp_path: Path, monkeypatch) -> Path:
    """The Recycle Bin of these tests."""
    import services.image_service as image_service

    place = tmp_path / "bin"
    place.mkdir()
    monkeypatch.setattr(
        image_service, "move_file_to_trash", lambda path: Path(path).rename(place / Path(path).name)
    )
    return place


@pytest.fixture
def two_images(test_db, tmp_path: Path):
    import database as db

    src = tmp_path / "src"
    src.mkdir()
    ids = []
    for name in ("a.png", "b.png"):
        path = src / name
        Image.new("RGB", (16, 16), color=(1, 2, 3)).save(path)
        image_id = db.add_image(path=str(path), filename=name)
        db.add_tags(image_id, [{"tag": "1girl", "confidence": 0.9}])
        ids.append(image_id)
    return ids


def _export(client, ids, out: Path, **extra):
    answer = client.post(
        "/api/dataset/export",
        json={
            "image_ids": ids,
            "output_folder": str(out),
            "naming_pattern": "{filename}",
            "trigger": "",
            "image_op": "copy",
            "overwrite_policy": "unique",
            "content_mode": "tags",
            **extra,
        },
    )
    assert answer.status_code == 200, answer.text
    return answer.json()


def _offered(client, out: Path) -> int:
    answer = client.post("/api/dataset/output-folder-status", json={"output_folder": str(out)})
    assert answer.status_code == 200, answer.text
    return answer.json()["earlier_export_files"]


def _clear(client, out: Path):
    return client.post("/api/dataset/earlier-export/trash", json={"output_folder": str(out)})


def _names(folder: Path) -> list[str]:
    return sorted(path.name for path in folder.iterdir())


def test_the_earlier_export_goes_and_the_next_one_keeps_its_names(
    test_client, two_images, tmp_path: Path, bin_folder: Path
):
    out = tmp_path / "set"
    _export(test_client, two_images, out)
    (out / "notes.txt").write_text("mine", encoding="utf-8")
    Image.new("RGB", (16, 16)).save(out / "mine.png")

    assert _offered(test_client, out) == 5
    answer = _clear(test_client, out)
    assert answer.status_code == 200, answer.text
    assert answer.json() == {"moved": 5, "total": 5, "stopped_at": None}
    assert _names(out) == ["mine.png", "notes.txt"]
    assert _names(bin_folder) == ["a.png", "a.txt", "b.png", "b.txt", "export_manifest.json"]

    _export(test_client, two_images[:1], out)
    assert _names(out) == ["a.png", "a.txt", "export_manifest.json", "mine.png", "notes.txt"]


def test_the_sentence_beside_a_caption_goes_with_it(
    test_client, two_images, tmp_path: Path, bin_folder: Path
):
    out = tmp_path / "set"
    _export(test_client, two_images, out, nl_sidecar=True)
    assert (out / "a_nl.txt").is_file()

    assert _clear(test_client, out).json()["stopped_at"] is None
    assert _names(out) == []


def test_pictures_that_were_moved_there_are_the_only_ones_and_stay(
    test_client, two_images, tmp_path: Path, bin_folder: Path
):
    out = tmp_path / "set"
    _export(test_client, two_images, out, image_op="move")

    assert _offered(test_client, out) == 0
    assert _clear(test_client, out).status_code == 409
    assert (out / "a.png").is_file()


def test_an_export_that_became_part_of_a_library_stays(
    test_client, two_images, tmp_path: Path, bin_folder: Path
):
    import database as db

    out = tmp_path / "set"
    _export(test_client, two_images, out)
    db.add_image(path=str(out / "a.png"), filename="a.png")

    assert _offered(test_client, out) == 0
    assert _clear(test_client, out).status_code == 409


def test_a_list_can_only_name_files_of_its_own_folder(
    test_client, two_images, tmp_path: Path, bin_folder: Path
):
    out = tmp_path / "set"
    _export(test_client, two_images, out)
    outside = tmp_path / "outside.png"
    Image.new("RGB", (16, 16)).save(outside)
    (out / "tool.exe").write_bytes(b"x")
    listed = json.loads((out / "export_manifest.json").read_text(encoding="utf-8"))
    listed["items"] += [
        {"output_path": str(outside), "caption_path": None},
        {"output_path": "../outside.png", "caption_path": ".."},
        {"output_path": str(out / "tool.exe"), "caption_path": str(out / "tool.exe")},
    ]
    (out / "export_manifest.json").write_text(json.dumps(listed), encoding="utf-8")

    assert _clear(test_client, out).json()["moved"] == 5
    assert outside.is_file()
    assert _names(out) == ["tool.exe"]


@pytest.mark.parametrize(
    "change", [{"items_truncated": True}, {"schema": "sd-image-sorter.dataset-package"}, {"items": None}]
)
def test_a_list_that_does_not_name_everything_offers_nothing(
    test_client, two_images, tmp_path: Path, bin_folder: Path, change
):
    out = tmp_path / "set"
    _export(test_client, two_images, out)
    listed = json.loads((out / "export_manifest.json").read_text(encoding="utf-8"))
    (out / "export_manifest.json").write_text(json.dumps({**listed, **change}), encoding="utf-8")

    assert _offered(test_client, out) == 0


def test_a_refusing_bin_deletes_nothing_and_the_rest_can_go_later(
    test_client, two_images, tmp_path: Path, bin_folder: Path, monkeypatch
):
    import services.image_service as image_service

    out = tmp_path / "set"
    _export(test_client, two_images, out)
    works = image_service.move_file_to_trash

    def refuse_b(path):
        if Path(path).name == "b.png":
            raise RuntimeError("in use")
        works(path)

    monkeypatch.setattr(image_service, "move_file_to_trash", refuse_b)
    assert _clear(test_client, out).json() == {"moved": 1, "total": 5, "stopped_at": "b.png"}
    assert _names(out) == ["a.txt", "b.png", "b.txt", "export_manifest.json"]

    monkeypatch.setattr(image_service, "move_file_to_trash", works)
    assert _offered(test_client, out) == 4
    assert _clear(test_client, out).json()["moved"] == 4
    assert _names(out) == []


def test_nothing_goes_while_an_export_is_running(
    test_client, two_images, tmp_path: Path, bin_folder: Path, monkeypatch
):
    import routers.dataset as dataset_router

    out = tmp_path / "set"
    _export(test_client, two_images, out)

    class Busy:
        @staticmethod
        def list_jobs(*, active_only: bool = False):
            return [{"kind": "dataset_export"}]

    monkeypatch.setattr(dataset_router, "get_bulk_job_service", Busy)
    assert _clear(test_client, out).status_code == 409
    assert (out / "a.png").is_file()
