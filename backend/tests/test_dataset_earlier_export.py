"""The earlier export in a folder can go to the Recycle Bin before the next one.

Exporting a changed training set into the same folder left the old pictures and
their old captions beside the new ones, and a trainer read both. The confirm
named that and offered no way out. Only what exports wrote themselves may go,
what somebody changed since only when that was said, never a file of the
user's, and never past the Recycle Bin.
"""

from __future__ import annotations

import json
import os
import sys
import threading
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


def _status(client, out: Path) -> dict:
    return client.post("/api/dataset/output-folder-status", json={"output_folder": str(out)}).json()


def _clear(client, out: Path, **extra):
    return client.post("/api/dataset/earlier-export/trash", json={"output_folder": str(out), **extra})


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
    assert answer.json() == {"moved": 5, "total": 5, "kept": 0, "stopped_at": None}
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


def test_a_sentence_file_the_export_did_not_write_stays(
    test_client, two_images, tmp_path: Path, bin_folder: Path
):
    out = tmp_path / "set"
    _export(test_client, two_images, out)
    (out / "a_nl.txt").write_text("mine", encoding="utf-8")

    assert _offered(test_client, out) == 5
    _clear(test_client, out)
    assert _names(out) == ["a_nl.txt"]


def test_what_was_changed_since_stays_and_is_counted(
    test_client, two_images, tmp_path: Path, bin_folder: Path
):
    out = tmp_path / "set"
    _export(test_client, two_images, out)
    (out / "a.txt").write_text("1girl, corrected by hand", encoding="utf-8")
    Image.new("RGB", (32, 32), color=(9, 9, 9)).save(out / "b.png")

    assert _offered(test_client, out) == 3
    assert _clear(test_client, out).json() == {"moved": 3, "total": 3, "kept": 2, "stopped_at": None}
    assert _names(out) == ["a.txt", "b.png"]
    assert (out / "a.txt").read_text(encoding="utf-8") == "1girl, corrected by hand"


def test_changed_files_go_as_well_when_that_was_said_so_the_next_export_is_whole(
    test_client, two_images, tmp_path: Path, bin_folder: Path
):
    out = tmp_path / "set"
    _export(test_client, two_images, out)
    (out / "a.txt").write_text("1girl, corrected by hand", encoding="utf-8")
    (out / "mine.txt").write_text("not from an export", encoding="utf-8")

    status = _status(test_client, out)
    assert (status["earlier_export_files"], status["earlier_export_changed"]) == (4, 1)
    assert status["earlier_export_changed_names"] == ["a.txt"]

    answer = _clear(test_client, out, include_changed=True)
    assert answer.json() == {"moved": 5, "total": 5, "kept": 0, "stopped_at": None}
    assert (bin_folder / "a.txt").read_text(encoding="utf-8") == "1girl, corrected by hand"

    _export(test_client, two_images, out)
    assert _names(out) == ["a.png", "a.txt", "b.png", "b.txt", "export_manifest.json", "mine.txt"]


def test_a_changed_file_is_still_known_after_another_export(
    test_client, two_images, tmp_path: Path, bin_folder: Path
):
    out = tmp_path / "set"
    _export(test_client, two_images, out)
    (out / "a.txt").write_text("1girl, corrected by hand", encoding="utf-8")
    _export(test_client, two_images, out)

    status = _status(test_client, out)
    assert (status["earlier_export_files"], status["earlier_export_changed_names"]) == (8, ["a.txt"])
    _clear(test_client, out, include_changed=True)
    assert _names(out) == []


def test_every_file_changed_still_leaves_a_way_out(
    test_client, two_images, tmp_path: Path, bin_folder: Path
):
    out = tmp_path / "set"
    _export(test_client, two_images[:1], out)
    (out / "a.txt").write_text("1girl, corrected by hand", encoding="utf-8")
    Image.new("RGB", (32, 32), color=(9, 9, 9)).save(out / "a.png")

    assert _status(test_client, out)["earlier_export_changed"] == 2
    assert _clear(test_client, out).status_code == 409
    assert _clear(test_client, out, include_changed=True).json()["moved"] == 3
    assert _names(out) == []


def test_a_picture_moved_over_an_exported_copy_never_goes_with_the_export(
    test_client, two_images, tmp_path: Path, bin_folder: Path
):
    out = tmp_path / "set"
    _export(test_client, two_images, out)
    _export(test_client, two_images[:1], out, image_op="move", overwrite_policy="overwrite")
    import database as db

    # Not even when the library forgot the picture.
    db.delete_images_by_ids([two_images[0]])
    _clear(test_client, out, include_changed=True)

    assert (out / "a.png").is_file(), "the only copy of the picture"
    assert (out / "a.txt").is_file()
    assert not (out / "b.png").exists()


def test_a_cropped_or_resized_export_can_go_as_well(
    test_client, two_images, tmp_path: Path, bin_folder: Path
):
    out = tmp_path / "set"
    resized = {"enabled": True, "subject_aware": False, "alpha_threshold": 128}
    _export(test_client, two_images, out, bucket_resize=resized)

    assert _offered(test_client, out) == 5
    _clear(test_client, out)
    assert _names(out) == []


def test_a_file_of_the_same_size_saved_later_is_not_the_exports(
    test_client, two_images, tmp_path: Path, bin_folder: Path
):
    out = tmp_path / "set"
    _export(test_client, two_images, out)
    written = (out / "a.txt").read_bytes()
    later = (out / "a.txt").stat().st_mtime + 60
    (out / "a.txt").write_bytes(written[::-1])
    os.utime(out / "a.txt", (later, later))

    _clear(test_client, out)
    assert _names(out) == ["a.txt"]


def test_two_exports_into_one_folder_go_together(
    test_client, two_images, tmp_path: Path, bin_folder: Path
):
    out = tmp_path / "set"
    _export(test_client, two_images, out)
    _export(test_client, two_images, out)
    assert (out / "a_2.png").is_file()

    assert _offered(test_client, out) == 9
    _clear(test_client, out)
    assert _names(out) == []


def test_the_list_of_an_older_version_offers_nothing(
    test_client, two_images, tmp_path: Path, bin_folder: Path
):
    out = tmp_path / "set"
    _export(test_client, two_images, out)
    listed = json.loads((out / "export_manifest.json").read_text(encoding="utf-8"))
    del listed["written_files"]
    (out / "export_manifest.json").write_text(json.dumps(listed), encoding="utf-8")

    assert _offered(test_client, out) == 0
    assert _clear(test_client, out).status_code == 409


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


def _link(folder: Path, at: Path) -> Path:
    """Another way to the same folder, as a junction or a link makes one."""
    if sys.platform == "win32":
        import _winapi

        _winapi.CreateJunction(str(folder), str(at))
    else:
        at.symlink_to(folder, target_is_directory=True)
    return at


@pytest.mark.parametrize("is_library_linked", [False, True])
def test_a_library_that_knows_the_folder_by_another_path_keeps_it_too(
    test_client, two_images, tmp_path: Path, bin_folder: Path, is_library_linked
):
    import database as db

    out = tmp_path / "set"
    out.mkdir()
    linked = _link(out, tmp_path / "linked")
    typed, known = (out, linked) if is_library_linked else (linked, out)
    _export(test_client, two_images, typed)
    db.add_image(path=str(known / "a.png"), filename="a.png")

    assert _offered(test_client, typed) == 0
    assert _clear(test_client, typed).status_code == 409


def test_a_list_can_only_name_files_of_its_own_folder(
    test_client, two_images, tmp_path: Path, bin_folder: Path
):
    out = tmp_path / "set"
    _export(test_client, two_images, out)
    outside = tmp_path / "outside.png"
    Image.new("RGB", (16, 16)).save(outside)
    (out / "tool.exe").write_bytes(b"x")
    (out / "other").mkdir()
    Image.new("RGB", (16, 16)).save(out / "other" / "mine.png")
    elsewhere = tmp_path / "elsewhere"
    elsewhere.mkdir()
    Image.new("RGB", (16, 16)).save(elsewhere / "far.png")
    _link(elsewhere, out / "mask")

    def noted(path: Path) -> dict:
        return {"size": path.stat().st_size, "mtime_ns": path.stat().st_mtime_ns}

    listed = json.loads((out / "export_manifest.json").read_text(encoding="utf-8"))
    for name in (str(outside), outside.as_posix(), "../outside.png", "mask/../../outside.png", "/outside.png"):
        listed["written_files"][name] = noted(outside)
    listed["written_files"]["tool.exe"] = noted(out / "tool.exe")
    listed["written_files"]["other/mine.png"] = noted(out / "other" / "mine.png")
    listed["written_files"]["mask/far.png"] = noted(elsewhere / "far.png")
    listed["written_files"]["a.png"] = "x"
    (out / "export_manifest.json").write_text(json.dumps(listed), encoding="utf-8")

    assert _clear(test_client, out).json()["moved"] == 4
    assert outside.is_file() and (elsewhere / "far.png").is_file()
    assert _names(out) == ["a.png", "mask", "other", "tool.exe"]


@pytest.mark.parametrize(
    "change", [{"schema": "sd-image-sorter.dataset-package"}, {"written_files": None}, {"written_files": ["a.png"]}]
)
def test_a_list_of_another_kind_offers_nothing(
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
    assert _clear(test_client, out).json() == {"moved": 2, "total": 5, "kept": 0, "stopped_at": "b.png"}
    assert _names(out) == ["b.png", "b.txt", "export_manifest.json"]

    monkeypatch.setattr(image_service, "move_file_to_trash", works)
    assert _offered(test_client, out) == 3
    assert _clear(test_client, out).json()["moved"] == 3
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


def test_an_export_cannot_start_while_the_earlier_one_is_being_moved(
    test_client, two_images, tmp_path: Path, bin_folder: Path, monkeypatch
):
    import services.image_service as image_service

    out = tmp_path / "set"
    _export(test_client, two_images, out)
    works = image_service.move_file_to_trash
    is_moving, may_go_on = threading.Event(), threading.Event()

    def slow(path):
        is_moving.set()
        assert may_go_on.wait(20)
        works(path)

    monkeypatch.setattr(image_service, "move_file_to_trash", slow)
    answers = []
    mover = threading.Thread(target=lambda: answers.append(_clear(test_client, out)))
    mover.start()
    assert is_moving.wait(20)
    body = {"image_ids": two_images, "output_folder": str(out), "overwrite_policy": "overwrite", "content_mode": "tags"}
    refused = [test_client.post(f"/api/dataset/export{way}", json=body) for way in ("", "/start")]
    again = _clear(test_client, out)
    may_go_on.set()
    mover.join(20)

    assert [one.status_code for one in refused] == [409, 409]
    assert again.status_code == 409 and "still being moved" in again.text
    assert answers[0].json()["moved"] == 5
    assert _names(out) == []


def test_masks_go_with_their_pictures(
    test_client, two_images, tmp_path: Path, bin_folder: Path, monkeypatch
):
    from services import mask_service

    mask = tmp_path / "mask-of-a.png"
    Image.new("L", (16, 16), color=255).save(mask)
    monkeypatch.setattr(mask_service, "get_mask_file", lambda image_id: mask if image_id == two_images[0] else None)
    out = tmp_path / "set"
    _export(test_client, two_images, out, mask_export="kohya")
    assert (out / "mask" / "a.png").is_file()

    assert _offered(test_client, out) == 6
    monkeypatch.setattr(
        "services.image_service.move_file_to_trash",
        lambda path: Path(path).rename(bin_folder / f"{Path(path).parent.name}-{Path(path).name}"),
    )
    _clear(test_client, out)
    assert [path for path in out.rglob("*") if path.is_file()] == []
