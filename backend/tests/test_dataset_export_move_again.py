"""Exporting a set again after its pictures were moved into the folder.

With "move" the pictures in the export folder are the user's originals. A second
export used to rename every one of them (``name_2``, then ``name_2_2``), and
"replace" refused the whole set because each picture was its own destination.
"""

from __future__ import annotations

from pathlib import Path

import pytest
from PIL import Image

import database as db

pytestmark = pytest.mark.usefixtures("authorize_legacy_dataset_exports")


@pytest.fixture
def pictures(test_db, tmp_path: Path):
    source = tmp_path / "src"
    source.mkdir()
    made = []
    for index, name in enumerate(["one.png", "two.png", "three.png"]):
        path = source / name
        Image.new("RGB", (16, 16), color=(40 * index, 90, 150)).save(path)
        image_id = db.add_image(path=str(path), filename=name)
        db.add_tags(image_id, [{"tag": "1girl", "confidence": 0.9}])
        made.append((image_id, path))
    return made


@pytest.fixture
def trashed(monkeypatch):
    import services.image_service as image_service

    gone: list[tuple[str, str]] = []

    def fake(path: str) -> None:
        gone.append((Path(path).name, Path(path).read_text(encoding="utf-8")))
        Path(path).unlink()

    monkeypatch.setattr(image_service, "move_file_to_trash", fake)
    return gone


def _export(client, ids, folder: Path, **more):
    body = {
        "image_ids": ids,
        "output_folder": str(folder),
        "naming_pattern": "{filename}",
        "image_op": "move",
        "overwrite_policy": "unique",
        **more,
    }
    response = client.post("/api/dataset/export", json=body)
    assert response.status_code == 200, response.text
    return response.json()


def _check(client, ids, folder: Path, **more) -> dict:
    """What the check before an export says about it."""
    from services.dataset_export.models import DatasetExportRequest
    from services.dataset_export.readiness import run_dataset_readiness

    report = run_dataset_readiness(
        DatasetExportRequest(
            **{
                "image_ids": ids,
                "output_folder": str(folder),
                "naming_pattern": "{filename}",
                "image_op": "move",
                "overwrite_policy": "unique",
                **more,
            }
        ),
        readiness_report_id="check",
        progress_callback=lambda *_: None,
        cancellation_requested=lambda: False,
    )
    return report.summary.model_dump()


def _files(folder: Path) -> list[str]:
    return sorted(path.name for path in folder.iterdir() if path.suffix != ".json")


PAIRS = ["one.png", "one.txt", "three.png", "three.txt", "two.png", "two.txt"]


@pytest.mark.parametrize("policy", ["unique", "overwrite"])
def test_moving_a_set_again_leaves_its_pictures_where_they_are(test_client, pictures, trashed, tmp_path, policy):
    ids = [image_id for image_id, _ in pictures]
    out = tmp_path / "out"
    assert _export(test_client, ids, out)["exported"] == 3
    before = {path.name: path.read_bytes() for path in out.glob("*.png")}

    again = _export(test_client, ids, out, overwrite_policy=policy, trigger="new_word")

    assert (again["exported"], again["error_count"]) == (3, 0), again
    assert _files(out) == PAIRS
    assert {path.name: path.read_bytes() for path in out.glob("*.png")} == before
    assert all("new_word" in path.read_text(encoding="utf-8") for path in out.glob("*.txt"))
    assert [Path(db.get_image_by_id(image_id)["path"]).name for image_id in ids] == ["one.png", "two.png", "three.png"]


def test_the_text_it_replaces_goes_to_the_recycle_bin(test_client, pictures, trashed, tmp_path):
    ids = [image_id for image_id, _ in pictures]
    out = tmp_path / "out"
    _export(test_client, ids, out)
    (out / "one.txt").write_text("written by hand", encoding="utf-8")
    trashed.clear()

    _export(test_client, ids, out)

    assert trashed == [("one (replaced).txt", "written by hand")], "the texts that did not change stay"


def test_a_text_the_export_wrote_itself_is_written_anew_and_leaves_nothing_behind(
    test_client, pictures, trashed, tmp_path
):
    ids = [image_id for image_id, _ in pictures]
    out = tmp_path / "out"
    _export(test_client, ids, out)

    _export(test_client, ids, out, trigger="new_word")

    assert trashed == []
    assert _files(out) == PAIRS


def test_the_check_names_the_edited_text_that_would_be_replaced(test_client, pictures, trashed, tmp_path):
    ids = [image_id for image_id, _ in pictures]
    out = tmp_path / "out"
    _export(test_client, ids, out)
    assert _check(test_client, ids, out, trigger="new_word")["replaced_files"] == 0
    (out / "one.txt").write_text("written by hand", encoding="utf-8")

    summary = _check(test_client, ids, out)
    assert (summary["replaced_files"], summary["replaced_names"]) == (1, ["one.txt"])

    # An export of another picture between the two does not make it forget.
    _export(test_client, ids[1:], out)
    assert _check(test_client, ids, out)["replaced_names"] == ["one.txt"]


@pytest.mark.parametrize("policy", ["unique", "overwrite"])
def test_copying_after_a_move_does_not_put_every_picture_there_twice(test_client, pictures, trashed, tmp_path, policy):
    ids = [image_id for image_id, _ in pictures]
    out = tmp_path / "out"
    _export(test_client, ids, out)

    summary = _check(test_client, ids, out, image_op="copy", overwrite_policy=policy)
    assert (summary["status"], summary["already_there_items"]) == ("ready", 3)
    again = _export(test_client, ids, out, image_op="copy", overwrite_policy=policy, trigger="new_word")

    assert (again["exported"], again["error_count"]) == (3, 0), again
    assert _files(out) == PAIRS
    assert all("new_word" in path.read_text(encoding="utf-8") for path in out.glob("*.txt"))
    status = test_client.post("/api/dataset/output-folder-status", json={"output_folder": str(out)}).json()
    assert (status["earlier_export_files"], status["earlier_export_changed"]) == (0, 0), "pictures of the user"


def test_a_cropped_copy_of_a_moved_picture_is_a_new_picture(test_client, pictures, trashed, tmp_path):
    ids = [image_id for image_id, _ in pictures]
    out = tmp_path / "out"
    _export(test_client, ids, out)
    before = (out / "one.png").read_bytes()

    resized = {"enabled": True, "subject_aware": False, "alpha_threshold": 128}
    _export(test_client, ids[:1], out, image_op="copy", bucket_resize=resized)

    assert (out / "one.png").read_bytes() == before
    assert (out / "one_2.png").is_file()


def test_a_mask_can_be_added_beside_moved_pictures(test_client, pictures, trashed, tmp_path, monkeypatch):
    from services import mask_service

    ids = [image_id for image_id, _ in pictures]
    out = tmp_path / "out"
    _export(test_client, ids, out)
    monkeypatch.setattr(mask_service, "MASKS_DIR", tmp_path / "masks")
    mask = mask_service.mask_path(ids[0])
    mask.parent.mkdir(parents=True, exist_ok=True)
    Image.new("L", (16, 16), color=255).save(mask)

    again = _export(test_client, ids[:1], out, image_op="copy", mask_export="kohya")

    assert (again["exported"], again["masks_written"], again["error_count"]) == (1, 1, 0), again
    assert _files(out) == ["mask", *PAIRS]


def test_a_text_that_cannot_go_to_the_recycle_bin_is_not_lost(test_client, pictures, tmp_path, monkeypatch):
    import services.image_service as image_service

    ids = [image_id for image_id, _ in pictures]
    out = tmp_path / "out"
    _export(test_client, ids, out)
    (out / "one.txt").write_text("written by hand", encoding="utf-8")

    def refuse(path: str) -> None:
        raise OSError("no recycle bin here")

    monkeypatch.setattr(image_service, "move_file_to_trash", refuse)
    again = _export(test_client, ids, out)

    assert (again["exported"], again["error_count"]) == (3, 0), again
    assert (out / "one (replaced).txt").read_text(encoding="utf-8") == "written by hand"
    assert (out / "one.txt").read_text(encoding="utf-8") != "written by hand"
    assert _files(out) == sorted([*PAIRS, "one (replaced).txt"])


def test_the_sentence_files_follow_as_well(test_client, pictures, trashed, tmp_path):
    ids = [image_id for image_id, _ in pictures]
    out = tmp_path / "out"
    _export(test_client, ids, out, nl_sidecar=True)

    again = _export(test_client, ids, out, nl_sidecar=True)

    assert (again["exported"], again["error_count"]) == (3, 0), again
    assert _files(out) == sorted([*PAIRS, "one_nl.txt", "two_nl.txt", "three_nl.txt"])


def test_pictures_that_got_a_number_keep_it(test_client, pictures, trashed, tmp_path):
    ids = [image_id for image_id, _ in pictures]
    out = tmp_path / "out"
    _export(test_client, ids, out, naming_pattern="set")
    names = _files(out)
    assert names == ["set.png", "set.txt", "set_2.png", "set_2.txt", "set_3.png", "set_3.txt"]

    _export(test_client, ids, out, naming_pattern="set")

    assert _files(out) == names


def test_a_new_picture_beside_them_never_takes_their_place(test_client, pictures, trashed, tmp_path):
    ids = [image_id for image_id, _ in pictures]
    out = tmp_path / "out"
    _export(test_client, ids, out)
    other = tmp_path / "other"
    other.mkdir()
    Image.new("RGB", (16, 16), color=(250, 0, 0)).save(other / "one.png")
    new_id = db.add_image(path=str(other / "one.png"), filename="one.png")
    db.add_tags(new_id, [{"tag": "solo", "confidence": 0.9}])
    kept = (out / "one.png").read_bytes()

    _export(test_client, [new_id, *ids], out)

    assert (out / "one.png").read_bytes() == kept
    assert _files(out) == sorted([*PAIRS, "one_2.png", "one_2.txt"])


@pytest.mark.parametrize("image_op", ["move", "copy"])
def test_replace_never_writes_over_another_picture_of_the_library(test_client, pictures, trashed, tmp_path, image_op):
    """After a move the folder holds originals: "replace" is for exported files."""
    ids = [image_id for image_id, _ in pictures]
    out = tmp_path / "out"
    _export(test_client, ids, out)
    other = tmp_path / "other"
    other.mkdir()
    Image.new("RGB", (16, 16), color=(250, 0, 0)).save(other / "one.png")
    new_id = db.add_image(path=str(other / "one.png"), filename="one.png")
    db.add_tags(new_id, [{"tag": "solo", "confidence": 0.9}])
    kept = (out / "one.png").read_bytes()

    _export(test_client, [new_id], out, image_op=image_op, overwrite_policy="overwrite")

    assert (out / "one.png").read_bytes() == kept
    assert db.get_image_by_id(ids[0]) is not None
    assert (out / "one_2.png").exists()


@pytest.mark.parametrize("policy", ["unique", "overwrite"])
def test_the_check_before_it_finds_nothing_wrong(test_client, pictures, trashed, tmp_path, policy):
    from services.dataset_export.models import DatasetReadinessRequest
    from services.dataset_export.readiness import run_dataset_readiness

    ids = [image_id for image_id, _ in pictures]
    out = tmp_path / "out"
    _export(test_client, ids, out)

    report = run_dataset_readiness(
        DatasetReadinessRequest(
            image_ids=ids,
            output_folder=str(out),
            naming_pattern="{filename}",
            image_op="move",
            overwrite_policy=policy,
        ),
        readiness_report_id="check",
        progress_callback=lambda *args, **kwargs: None,
        cancellation_requested=lambda: False,
    )

    assert report.summary.blocker_count == 0, report.issues
    assert report.summary.already_there_items == 3
    assert [Path(pair.output_image_path).name for pair in report.sample_pairs] == ["one.png", "two.png", "three.png"]


def test_the_preview_names_them_as_they_stay(test_client, pictures, trashed, tmp_path):
    ids = [image_id for image_id, _ in pictures]
    out = tmp_path / "out"
    _export(test_client, ids, out)

    shown = test_client.post("/api/dataset/export-preview", json={
        "image_ids": ids, "output_folder": str(out), "naming_pattern": "{filename}", "image_op": "move",
    }).json()["items"]

    assert [item["output_image_name"] for item in shown] == ["one.png", "two.png", "three.png"]


def test_replace_still_replaces_what_an_export_wrote(test_client, pictures, trashed, tmp_path):
    ids = [image_id for image_id, _ in pictures]
    out = tmp_path / "out"
    _export(test_client, ids, out, image_op="copy")

    _export(test_client, ids, out, image_op="copy", overwrite_policy="overwrite")

    assert _files(out) == PAIRS


def test_replace_still_replaces_a_copy_that_a_library_took_in(test_client, pictures, trashed, tmp_path):
    ids = [image_id for image_id, _ in pictures]
    out = tmp_path / "out"
    _export(test_client, ids, out, image_op="copy")
    db.add_image(path=str(out / "one.png"), filename="one.png")

    _export(test_client, ids, out, image_op="copy", overwrite_policy="overwrite")

    assert _files(out) == PAIRS


def test_replace_leaves_a_moved_picture_that_no_library_knows(test_client, test_db, trashed, tmp_path):
    out = tmp_path / "out"
    for name, colour in (("a", (1, 2, 3)), ("b", (200, 2, 3))):
        (tmp_path / name).mkdir()
        Image.new("RGB", (16, 16), color=colour).save(tmp_path / name / "one.png")
    first, second = str(tmp_path / "a" / "one.png"), str(tmp_path / "b" / "one.png")
    common = {"allow_empty_captions": True}
    _export(test_client, [], out, image_paths=[first], **common)
    kept = (out / "one.png").read_bytes()

    _export(test_client, [], out, image_paths=[second], image_op="copy", overwrite_policy="overwrite", **common)

    assert (out / "one.png").read_bytes() == kept
    assert (out / "one_2.png").exists()


# Cases a reviewer broke with "replace" before this rule: whatever would be written
# over and no export can write again goes to the Recycle Bin first.


def _binned(folder: Path) -> list[bytes]:
    return [path.read_bytes() for path in folder.iterdir()] if folder.exists() else []


def _two_named_alike(tmp_path: Path) -> tuple[str, str]:
    for name, colour in (("a", (1, 2, 3)), ("b", (200, 2, 3))):
        (tmp_path / name).mkdir()
        Image.new("RGB", (16, 16), color=colour).save(tmp_path / name / "one.png")
    return str(tmp_path / "a" / "one.png"), str(tmp_path / "b" / "one.png")


LOOSE = {"allow_empty_captions": True, "overwrite_policy": "overwrite"}


def test_a_source_there_is_known_however_its_path_is_spelled(test_client, test_db, tmp_path):
    first, second = _two_named_alike(tmp_path)
    out = tmp_path / "out"
    _export(test_client, [], out, image_paths=[first], **LOOSE)
    kept = (out / "one.png").read_bytes()

    _export(test_client, [], out, image_paths=[second, str(out / ".." / "out" / "one.png")], **LOOSE)

    assert (out / "one.png").read_bytes() == kept
    assert _files(out) == ["one.png", "one.txt", "one_2.png", "one_2.txt"]


def test_a_moved_picture_survives_the_loss_of_the_list(test_client, test_db, recycle_bin, tmp_path):
    first, second = _two_named_alike(tmp_path)
    out = tmp_path / "out"
    _export(test_client, [], out, image_paths=[first], **LOOSE)
    kept = (out / "one.png").read_bytes()
    (out / "export_manifest.json").unlink()

    _export(test_client, [], out, image_paths=[second], image_op="copy", **LOOSE)

    assert kept in _binned(recycle_bin)


def test_a_picture_is_noted_as_moved_even_when_its_text_fails(test_client, test_db, tmp_path):
    first, second = _two_named_alike(tmp_path)
    out = tmp_path / "out"
    (out / "one.txt").mkdir(parents=True)
    kept = Path(first).read_bytes()
    assert _export(test_client, [], out, image_paths=[first], **LOOSE)["error_count"] == 1
    (out / "one.txt").rmdir()

    _export(test_client, [], out, image_paths=[second], image_op="copy", **LOOSE)

    assert (out / "one.png").read_bytes() == kept


@pytest.mark.parametrize("name", ["one.txt", "one_nl.txt"])
def test_replace_keeps_a_text_somebody_edited_in_the_recycle_bin(test_client, pictures, recycle_bin, tmp_path, name):
    ids = [image_id for image_id, _ in pictures]
    out = tmp_path / "out"
    for image_op in ("copy", "move"):
        _export(test_client, ids, out, image_op=image_op, nl_sidecar=True, overwrite_policy="overwrite")
        (out / name).write_text(f"by hand {image_op}", encoding="utf-8")

        _export(test_client, ids, out, image_op=image_op, nl_sidecar=True, overwrite_policy="overwrite")

        assert f"by hand {image_op}".encode() in _binned(recycle_bin)


def test_replace_keeps_a_picture_put_there_by_hand_in_the_recycle_bin(test_client, pictures, recycle_bin, tmp_path):
    out = tmp_path / "out"
    out.mkdir()
    Image.new("RGB", (16, 16), color=(9, 99, 9)).save(out / "one.png")
    mine = (out / "one.png").read_bytes()

    _export(test_client, [pictures[0][0]], out, image_op="copy", overwrite_policy="overwrite")

    assert _binned(recycle_bin) == [mine]
    assert _files(out) == ["one.png", "one.txt"]


def test_replace_still_works_where_there_is_no_recycle_bin(test_client, pictures, tmp_path, monkeypatch):
    import services.image_service as image_service

    def refuse(path: str) -> None:
        raise OSError("a network drive")

    monkeypatch.setattr(image_service, "move_file_to_trash", refuse)
    out = tmp_path / "out"
    out.mkdir()
    (out / "one.txt").write_text("old", encoding="utf-8")

    done = _export(test_client, [pictures[0][0]], out, image_op="copy", overwrite_policy="overwrite")

    assert (done["exported"], done["error_count"]) == (1, 0)
    assert (out / "one.txt").read_text(encoding="utf-8") != "old"


def test_a_replaced_mask_and_picture_go_to_the_recycle_bin_once_the_new_ones_are_there(test_client, pictures, recycle_bin, tmp_path):
    """Rows with a changed picture are written whole or not at all: the old files wait until then."""
    out = tmp_path / "out"
    out.mkdir()
    Image.new("RGB", (16, 16), color=(9, 99, 9)).save(out / "one.png")
    (out / "one.txt").write_text("by hand", encoding="utf-8")
    mine = (out / "one.png").read_bytes()

    _export(
        test_client, [pictures[0][0]], out, image_op="copy", overwrite_policy="overwrite",
        bucket_resize={"enabled": True, "subject_aware": False, "alpha_threshold": 128},
    )

    assert sorted(_binned(recycle_bin)) == sorted([mine, b"by hand"])
    assert _files(out) == ["one.png", "one.txt"]
    assert (out / "one.png").read_bytes() != mine


def test_replace_beside_the_originals_keeps_an_edited_text_and_never_touches_the_picture(test_client, pictures, recycle_bin, tmp_path):
    image_id, source = pictures[0]
    source = Path(source)
    before = source.read_bytes()
    beside = source.with_suffix(".txt")
    beside.write_text("by hand", encoding="utf-8")

    done = _export(test_client, [image_id], tmp_path / "unused", image_op="copy", output_mode="beside_image", overwrite_policy="overwrite")

    assert (done["exported"], done["error_count"]) == (1, 0)
    assert _binned(recycle_bin) == [b"by hand"]
    assert source.read_bytes() == before
    assert beside.read_text(encoding="utf-8") != "by hand"


def test_clearing_the_earlier_export_does_not_forget_which_pictures_were_moved(test_client, test_db, recycle_bin, tmp_path):
    first, second = _two_named_alike(tmp_path)
    out = tmp_path / "out"
    Image.new("RGB", (16, 16), color=(5, 5, 5)).save(tmp_path / "two.png")
    _export(test_client, [], out, image_paths=[first], **LOOSE)
    kept = (out / "one.png").read_bytes()
    _export(test_client, [], out, image_paths=[str(tmp_path / "two.png")], image_op="copy", **LOOSE)
    cleared = test_client.post("/api/dataset/earlier-export/trash", json={"output_folder": str(out)})
    assert cleared.status_code == 200, cleared.text
    assert "one.png" in _files(out) and "two.png" not in _files(out)

    _export(test_client, [], out, image_paths=[second], image_op="copy", **LOOSE)

    assert (out / "one.png").read_bytes() == kept


def _broken_copy(monkeypatch, is_broken) -> None:
    """Copies of these files stop half way, as on a full drive."""
    from services.dataset_export import engine

    original = engine.shutil.copy2

    def copy2(source, target, **more):
        if is_broken(Path(source), Path(target)):
            Path(target).write_bytes(b"half")
            raise OSError("the drive is full")
        return original(source, target, **more)

    monkeypatch.setattr(engine.shutil, "copy2", copy2)


def test_a_copy_that_stops_half_way_leaves_the_old_files(test_client, pictures, recycle_bin, tmp_path, monkeypatch):
    out = tmp_path / "out"
    out.mkdir()
    Image.new("RGB", (16, 16), color=(9, 99, 9)).save(out / "one.png")
    for name in ("one.txt", "one_nl.txt"):
        (out / name).write_text("by hand", encoding="utf-8")
    before = {path.name: path.read_bytes() for path in out.iterdir()}
    _broken_copy(monkeypatch, lambda source, target: True)

    done = _export(test_client, [pictures[0][0]], out, image_op="copy", overwrite_policy="overwrite", nl_sidecar=True)

    assert (done["exported"], done["error_count"]) == (0, 1)
    assert {path.name: path.read_bytes() for path in out.iterdir() if path.suffix != ".json"} == before
    assert _binned(recycle_bin) == []


@pytest.mark.parametrize("is_exported_copy", [False, True])
def test_a_picture_in_use_that_cannot_be_moved_leaves_the_one_it_would_replace(
    test_client, pictures, recycle_bin, tmp_path, monkeypatch, is_exported_copy
):
    from services.dataset_export import engine

    out = tmp_path / "out"
    out.mkdir()
    image_id, source = pictures[0]
    if is_exported_copy:
        (tmp_path / "other").mkdir()
        other = tmp_path / "other" / "one.png"
        Image.new("RGB", (16, 16), color=(7, 77, 7)).save(other)
        _export(test_client, [], out, image_paths=[str(other)], image_op="copy", **LOOSE)
        (out / "one.txt").unlink()
    else:
        Image.new("RGB", (16, 16), color=(9, 99, 9)).save(out / "one.png")
    before = (out / "one.png").read_bytes()

    def copies_and_stops(asked, target):
        """What Windows does with a picture another program has open: it is copied and cannot be removed."""
        engine.shutil.copy2(asked, target)
        raise PermissionError("in use")

    monkeypatch.setattr(engine, "_move_file_atomically", copies_and_stops)

    done = _export(test_client, [image_id], out, overwrite_policy="overwrite")

    assert (done["exported"], done["error_count"]) == (0, 1), done
    assert source.exists() and (out / "one.png").read_bytes() == before
    assert _files(out) == ["one.png"] and _binned(recycle_bin) == []


@pytest.mark.parametrize("length", [246, 251])
def test_a_picture_with_a_very_long_name_is_exported(test_client, test_db, tmp_path, length):
    name = "n" * (length - 4) + ".png"
    source, out = tmp_path / "s", tmp_path / "o"
    source.mkdir()
    try:
        Image.new("RGB", (16, 16), color=(1, 2, 3)).save(source / name)
    except OSError:
        pytest.skip("this Windows does not take paths of that length")
    image_id = db.add_image(path=str(source / name), filename=name)
    db.add_tags(image_id, [{"tag": "1girl", "confidence": 0.9}])

    for _ in range(2):
        done = _export(test_client, [image_id], out, image_op="copy", overwrite_policy="overwrite")
        assert (done["exported"], done["error_count"]) == (1, 0), done["error_messages"]
    assert name in _files(out)


def test_a_mask_name_that_is_taken_matters_only_when_there_is_a_mask(test_client, pictures, tmp_path):
    out = tmp_path / "out"
    out.mkdir()
    mine = out / "one-masklabel.png"
    Image.new("RGB", (8, 8), color=(1, 2, 3)).save(mine)
    db.add_image(path=str(mine), filename=mine.name)

    done = _export(
        test_client, [pictures[0][0]], out, image_op="copy", overwrite_policy="overwrite", mask_export="onetrainer"
    )

    assert (done["exported"], done["error_count"]) == (1, 0), done


def test_moving_over_an_exported_copy_leaves_nothing_in_the_recycle_bin(test_client, pictures, recycle_bin, tmp_path):
    out = tmp_path / "out"
    image_id, source = pictures[0]
    content = source.read_bytes()
    (tmp_path / "other").mkdir()
    other = tmp_path / "other" / "one.png"
    Image.new("RGB", (16, 16), color=(7, 77, 7)).save(other)
    _export(test_client, [], out, image_paths=[str(other)], image_op="copy", **LOOSE)
    exported_copy = (out / "one.png").read_bytes()

    done = _export(test_client, [image_id], out, overwrite_policy="overwrite")

    assert (done["exported"], done["error_count"]) == (1, 0), done
    assert (out / "one.png").read_bytes() == content
    assert _files(out) == ["one.png", "one.txt"]
    assert exported_copy not in _binned(recycle_bin)
