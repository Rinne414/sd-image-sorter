"""Exporting a set with "overwrite" into a folder that holds pictures of the library.

It used to write over them for good. When the replaced file was the original of
another picture of the same set, that picture was then exported from the copy.
"""

from __future__ import annotations

from pathlib import Path

import pytest
from PIL import Image

import database as db
from services import publish_service


def _picture(path: Path, colour: tuple[int, int, int]) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", (16, 16), color=colour).save(path)
    return db.add_image(path=str(path), filename=path.name)


def _export(ids: list[int], out: Path, **more):
    return publish_service.export_set(
        items=[{"image_id": image_id} for image_id in ids],
        output_folder=str(out),
        metadata_option="keep",
        **{"overwrite": True, **more},
    )


@pytest.fixture
def trashed(monkeypatch):
    import services.image_service as image_service

    gone: dict[str, bytes] = {}

    def fake(path: str) -> None:
        gone[Path(path).name] = Path(path).read_bytes()
        Path(path).unlink()

    monkeypatch.setattr(image_service, "move_file_to_trash", fake)
    return gone


def test_a_picture_of_the_library_goes_to_the_recycle_bin_first(test_db, trashed, tmp_path):
    out = tmp_path / "out"
    _picture(out / "01.png", (1, 1, 1))
    original = (out / "01.png").read_bytes()
    new_id = _picture(tmp_path / "src" / "new.png", (200, 0, 0))

    result = _export([new_id], out)

    assert result["errors"] == []
    assert trashed == {"01 (replaced).png": original}
    assert (out / "01.png").read_bytes() == (tmp_path / "src" / "new.png").read_bytes()


def test_it_stays_when_there_is_no_recycle_bin(test_db, tmp_path, monkeypatch):
    import services.image_service as image_service

    def refuse(path: str) -> None:
        raise OSError("no recycle bin here")

    monkeypatch.setattr(image_service, "move_file_to_trash", refuse)
    out = tmp_path / "out"
    _picture(out / "01.png", (1, 1, 1))
    original = (out / "01.png").read_bytes()
    new_id = _picture(tmp_path / "src" / "new.png", (200, 0, 0))

    result = _export([new_id], out)

    assert (out / "01.png").read_bytes() == original
    assert len(result["errors"]) == 1 and result["exported"] == []


def test_the_originals_of_the_set_itself_are_never_replaced(test_db, trashed, tmp_path):
    folder = tmp_path / "pictures"
    first, second = _picture(folder / "01.png", (1, 1, 1)), _picture(folder / "02.png", (200, 0, 0))
    before = {path.name: path.read_bytes() for path in folder.iterdir()}

    result = _export([second, first], folder)

    assert {path.name: path.read_bytes() for path in folder.iterdir()} == before
    assert trashed == {}
    assert [error["image_id"] for error in result["errors"]] == [second, first]
    assert "01.png" in result["errors"][0]["error"]


def test_an_exported_copy_is_replaced(test_db, trashed, tmp_path):
    out = tmp_path / "out"
    first = _picture(tmp_path / "src" / "a.png", (1, 1, 1))
    second = _picture(tmp_path / "src" / "b.png", (200, 0, 0))
    _export([first], out)

    result = _export([second], out)

    assert result["errors"] == []
    assert trashed == {"01 (replaced).png": (tmp_path / "src" / "a.png").read_bytes()}
    assert [path.name for path in out.iterdir()] == ["01.png"]
    assert (out / "01.png").read_bytes() == (tmp_path / "src" / "b.png").read_bytes()


def test_a_caption_that_is_already_there_is_kept_without_overwrite(test_db, trashed, tmp_path):
    out = tmp_path / "out"
    out.mkdir()
    (out / "caption.txt").write_text("written by hand\n", encoding="utf-8")
    image_id = _picture(tmp_path / "src" / "a.png", (1, 1, 1))

    result = _export([image_id], out, overwrite=False, caption_text="new words")

    assert (out / "caption.txt").read_text(encoding="utf-8") == "written by hand\n"
    assert result["caption_file"] == "caption_2.txt"
    assert (out / "caption_2.txt").read_text(encoding="utf-8") == "new words\n"
    for words, name in (("written by hand", "caption.txt"), ("new words", "caption_2.txt")):
        again = _export([image_id], out, overwrite=False, caption_text=words)
        assert again["caption_file"] == name, "the same words need no second file"


def test_the_same_set_once_more_replaces_nothing(test_db, trashed, tmp_path):
    out = tmp_path / "out"
    ids = [_picture(tmp_path / "src" / f"{name}.png", (index * 40, 1, 1)) for index, name in enumerate("abc")]
    _export(ids, out, caption_text="words")

    again = _export(ids, out, caption_text="words")

    assert (len(again["exported"]), again["errors"], trashed) == (3, [], {})
    assert sorted(path.name for path in out.iterdir()) == ["01.png", "02.png", "03.png", "caption.txt"]


@pytest.mark.parametrize("step", ["copy", "rename"])
def test_a_picture_that_could_not_be_written_leaves_the_old_one(test_db, trashed, tmp_path, monkeypatch, step):
    from services import replaced_files

    out = tmp_path / "out"
    first = _picture(tmp_path / "src" / "a.png", (1, 1, 1))
    second = _picture(tmp_path / "src" / "b.png", (200, 0, 0))
    _export([first], out)
    original_replace = replaced_files.os.replace

    def broken_copy(*_args, **_more):
        raise RuntimeError("an image library gave up")

    def broken_rename(source, target):
        if Path(target).name == "01.png" and ".tmp" not in Path(source).name:
            raise OSError("in use")
        original_replace(source, target)

    if step == "copy":
        monkeypatch.setattr(publish_service, "_write_export_copy", broken_copy)
    else:
        monkeypatch.setattr(replaced_files.os, "replace", broken_rename)
    assert len(_export([second], out)["errors"]) == 1

    assert trashed == {}
    assert [path.name for path in out.iterdir()] == ["01.png"]
    assert (out / "01.png").read_bytes() == (tmp_path / "src" / "a.png").read_bytes()


def test_a_folder_of_that_name_is_no_picture_to_replace(test_db, trashed, tmp_path):
    out = tmp_path / "out"
    (out / "01.png").mkdir(parents=True)
    (out / "01.png" / "mine.txt").write_text("mine", encoding="utf-8")

    result = _export([_picture(tmp_path / "src" / "a.png", (1, 1, 1))], out)

    assert (len(result["errors"]), trashed) == (1, {})
    assert (out / "01.png" / "mine.txt").read_text(encoding="utf-8") == "mine"
    assert [path.name for path in out.iterdir()] == ["01.png"]
