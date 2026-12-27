"""The file that is written over is never lost while a Recycle Bin works, and a failure is told."""

from __future__ import annotations

import os
import stat
from pathlib import Path

import pytest

import services.image_service as image_service
from services.replaced_files import ReplacedFiles, drop_replaced, put_in_place
from utils.atomic_staging import create_staging_sibling

only_windows = pytest.mark.skipif(os.name != "nt", reason="an open file cannot be renamed only on Windows")


@pytest.fixture
def folder(tmp_path: Path) -> Path:
    made = tmp_path / "f"
    made.mkdir()
    return made


def _old_and_staged(folder: Path, name: str = "one.txt") -> tuple[Path, Path]:
    target, staged = folder / name, folder / "staged.txt"
    target.write_text("old", encoding="utf-8")
    staged.write_text("new", encoding="utf-8")
    return target, staged


def _refuse(path: str) -> None:
    raise OSError("no recycle bin here")


def _contents(folder: Path) -> dict[str, str]:
    return {path.name: path.read_text(encoding="utf-8") for path in folder.iterdir()}


def _replace(target: Path, words: str, *, is_replace_chosen: bool = True) -> ReplacedFiles:
    with ReplacedFiles(is_replace_chosen=is_replace_chosen) as replaced:
        replaced.make_room(target)
        target.write_text(words, encoding="utf-8")
    return replaced


@pytest.mark.parametrize("length", [200, 240, 246, 251, 255])
def test_a_long_name_does_not_cost_the_old_file(folder, recycle_bin, length):
    target = folder / ("n" * (length - 4) + ".txt")
    try:
        target.write_text("old", encoding="utf-8")
    except OSError:
        pytest.skip("this Windows does not take paths of that length")

    replaced = _replace(target, "new")

    assert replaced.left == []
    assert [path.read_text(encoding="utf-8") for path in recycle_bin.iterdir()] == ["old"]
    assert _contents(folder) == {target.name: "new"}


def test_a_staging_name_fits_beside_the_longest_name(folder):
    for name in ["n" * 251 + ".txt", "short.txt"]:
        staging, descriptor = create_staging_sibling(folder / name)
        os.close(descriptor)
        assert len(staging.name) <= 255 and staging.name.startswith(".") and staging.suffix == ".txt"


@only_windows
def test_a_file_in_use_leaves_nothing_behind_however_often_it_is_tried(folder, recycle_bin):
    target, _staged = _old_and_staged(folder)
    with target.open("r", encoding="utf-8"):
        for _ in range(12):
            with pytest.raises(PermissionError):
                _replace(target, "new")
    assert _contents(folder) == {"one.txt": "old", "staged.txt": "new"}

    assert _replace(target, "new").left == []
    assert target.read_text(encoding="utf-8") == "new"


def test_a_read_only_file_that_no_bin_takes_stays_under_a_name_that_says_what_it_is(folder, monkeypatch):
    if os.name != "nt":
        pytest.skip("a read-only file can be deleted there")
    monkeypatch.setattr(image_service, "move_file_to_trash", _refuse)
    target, staged = _old_and_staged(folder)
    target.chmod(stat.S_IREAD)

    left = put_in_place(staged, target)

    assert left is not None and left.path.name == "one (replaced).txt"
    assert _contents(folder) == {"one.txt": "new", "one (replaced).txt": "old"}
    left.path.chmod(stat.S_IWRITE)


@pytest.mark.parametrize("is_replace_chosen", [True, False])
def test_a_bin_that_takes_the_file_and_then_complains_took_it(folder, monkeypatch, is_replace_chosen):
    taken: list[str] = []

    def takes_and_complains(path: str) -> None:
        taken.append(Path(path).read_text(encoding="utf-8"))
        Path(path).unlink()
        raise OSError("the bin says no")

    monkeypatch.setattr(image_service, "move_file_to_trash", takes_and_complains)
    target, _staged = _old_and_staged(folder)

    replaced = _replace(target, "new", is_replace_chosen=is_replace_chosen)

    assert (taken, replaced.left) == (["old"], [])
    assert target.read_text(encoding="utf-8") == "new"


@pytest.mark.parametrize("is_replace_chosen", [True, False])
def test_without_a_bin_only_a_chosen_replace_replaces_for_good(folder, monkeypatch, is_replace_chosen):
    monkeypatch.setattr(image_service, "move_file_to_trash", _refuse)
    target, staged = _old_and_staged(folder)
    staged.unlink()

    replaced = _replace(target, "new", is_replace_chosen=is_replace_chosen)

    kept = {} if is_replace_chosen else {"one (replaced).txt": "old"}
    assert _contents(folder) == {"one.txt": "new", **kept}
    assert [left.path.name for left in replaced.left] == list(kept)


def test_a_name_that_cannot_be_given_does_not_cost_the_file(folder, monkeypatch, recycle_bin):
    from services import replaced_files

    target, away = _old_and_staged(folder)

    def no_free_name(*_args, **_more):
        raise FileExistsError("every name is taken")

    monkeypatch.setattr(replaced_files, "first_free_path", no_free_name)

    assert drop_replaced(target, away) is None
    assert [path.read_text(encoding="utf-8") for path in recycle_bin.iterdir()] == ["new"]


def test_a_must_keep_file_comes_back_when_the_bin_refuses(folder, monkeypatch):
    monkeypatch.setattr(image_service, "move_file_to_trash", _refuse)
    target, staged = _old_and_staged(folder)

    with pytest.raises(OSError, match="Recycle Bin"):
        put_in_place(staged, target, must_keep=True)

    assert _contents(folder) == {"one.txt": "old"}
