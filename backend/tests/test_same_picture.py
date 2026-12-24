"""Doubles: only a second file of the same picture is suggested to go, never a picture that is merely alike."""
from pathlib import Path

import numpy as np
import pytest
from PIL import Image, ImageDraw

import thumbnail_cache
from services import duplicate_group_service as doubles
from services import same_picture


class Job:
    cancelled = False

    def set_progress(self, **_said):
        pass

    def commit_result(self, *, publish_callback, **_said):
        publish_callback()
        return True


@pytest.fixture
def pictures(tmp_path, monkeypatch):
    monkeypatch.setattr(thumbnail_cache, "CACHE_DIR", tmp_path / "thumbs", raising=False)
    return tmp_path


def draw(seed: int = 1, is_winking: bool = False) -> Image.Image:
    """A face on a ground of soft colours; winking differs in one small place only."""
    ground = np.random.default_rng(seed).integers(40, 215, (6, 6, 3), dtype=np.uint8)
    picture = Image.fromarray(ground).resize((768, 768), Image.Resampling.BICUBIC)
    pen = ImageDraw.Draw(picture)
    pen.ellipse((220, 180, 548, 588), fill=(244, 214, 196))
    pen.ellipse((290, 330, 350, 390), fill=(40, 60, 150))
    pen.line((410, 362, 480, 362), fill=(60, 40, 40), width=5) if is_winking else pen.ellipse((415, 330, 475, 390), fill=(40, 60, 150))
    return picture


def member(number: int, path: Path) -> dict:
    with Image.open(path) as picture:
        width, height = picture.size
    return {"id": number, "path": str(path), "filename": path.name, "width": width, "height": height, "file_size": path.stat().st_size}


def groups_of(*paths: Path) -> list[list[str]]:
    found = same_picture.groups_of_one_picture([member(n, path) for n, path in enumerate(paths)], lambda: False, lambda *_: None)
    return [[one["filename"] for one in group] for group in found]


def test_a_copy_saved_again_or_smaller_is_the_same_picture(pictures):
    first = pictures / "first.png"
    draw().save(first)
    draw().save(pictures / "again.jpg", quality=70)
    draw().save(pictures / "again.webp", quality=80)
    draw().resize((384, 384), Image.Resampling.LANCZOS).save(pictures / "half.png")
    others = [pictures / name for name in ("again.jpg", "again.webp", "half.png")]

    assert groups_of(first, *others) == [["first.png", "again.jpg", "again.webp", "half.png"]]


def test_one_eye_closed_is_another_picture(pictures):
    draw().save(pictures / "open.png")
    draw(is_winking=True).save(pictures / "wink.png")
    draw(is_winking=True).save(pictures / "wink-copy.png")

    assert groups_of(*(pictures / name for name in ("open.png", "wink.png", "wink-copy.png"))) == [["wink.png", "wink-copy.png"]]


def test_a_file_that_cannot_be_read_is_nobodys_double(pictures):
    draw().save(pictures / "good.png")
    (pictures / "broken.png").write_bytes(b"no picture")
    good = member(1, pictures / "good.png")
    broken = {**good, "id": 2, "path": str(pictures / "broken.png")}
    gone = {**good, "id": 3, "path": str(pictures / "gone.png")}

    assert same_picture.groups_of_one_picture([good, broken, gone], lambda: False, lambda *_: None) == []


def test_a_stopped_search_gives_no_answer(pictures):
    draw().save(pictures / "one.png")
    assert same_picture.groups_of_one_picture([member(1, pictures / "one.png")], lambda: True, lambda *_: None) is None


@pytest.fixture
def scanned(test_db, pictures, monkeypatch):
    """Picture 1 with its copy 2, and picture 3 with its copy 4; all four look the same to CLIP."""
    from similarity import embedding_to_bytes

    monkeypatch.setattr(doubles, "_state_path", lambda: pictures / "duplicate-groups.json")
    vector = np.zeros(768, dtype=np.float32)
    vector[0] = 1.0
    with test_db.get_db() as conn:
        for number, is_winking in ((1, False), (2, False), (3, True), (4, True)):
            path = pictures / f"{number}.png"
            draw(is_winking=is_winking).save(path)
            conn.execute(
                "INSERT INTO images (id, path, filename, embedding, width, height, file_size, is_readable) VALUES (?, ?, ?, ?, 768, 768, ?, 1)",
                (number, str(path), path.name, embedding_to_bytes(vector), 1000 - number),
            )
    doubles.run_duplicate_scan(Job(), threshold=0.98, keep="largest")
    return test_db


def shown(kind):
    return [[(one["id"], one["suggested_keep"]) for one in group["members"]] for group in doubles.get_groups_page(kind=kind)["groups"]]


def test_the_scan_tells_copies_from_pictures_that_are_only_alike(scanned):
    assert sorted(shown("same")) == [[(1, True), (2, False)], [(3, True), (4, False)]]
    assert shown("alike") == [[(1, True), (3, False)]]
    assert [len(group) for group in shown(None)] == [4]
    summary = doubles.get_groups_page(kind="same")["summary"]
    assert (summary["same_count"], summary["alike_count"], summary["redundant_count"]) == (2, 1, 2)


def test_of_two_equal_files_the_one_named_as_a_copy_goes(scanned):
    with scanned.get_db() as conn:
        conn.execute("UPDATE images SET filename = 'umbrella (1).png', file_size = 500 WHERE id = 1")
        conn.execute("UPDATE images SET filename = 'umbrella.png', file_size = 500 WHERE id = 2")
    for keep in ("largest", "best"):
        doubles.run_duplicate_scan(Job(), threshold=0.98, keep=keep)
        assert [(2, True), (1, False)] in shown("same"), keep


def test_of_two_equal_files_the_older_one_stays_whichever_was_imported_first(scanned):
    # An import takes the newest file first, so the smaller id is often the later picture.
    with scanned.get_db() as conn:
        conn.execute("UPDATE images SET file_size = 500, library_order_time = NULL, created_at = '2026-12-24 14:42:58' WHERE id = 1")
        conn.execute("UPDATE images SET file_size = 500, library_order_time = NULL, created_at = '2026-10-17 19:55:14' WHERE id = 2")
    for keep in ("largest", "best"):
        doubles.run_duplicate_scan(Job(), threshold=0.98, keep=keep)
        assert [(2, True), (1, False)] in shown("same"), keep
    made = {one["id"]: one["made"] for group in doubles.get_groups_page(kind="same")["groups"] for one in group["members"]}
    assert (made[1], made[2]) == ("2026-12-24 14:42:58", "2026-10-17 19:55:14")


@pytest.mark.parametrize("name, is_copy", [
    ("ComfyUI_05114_ (1).png", True), ("cat(2).webp", True), ("cat - Copy.png", True), ("cat - Copy (3).png", True),
    ("cat copy 2.png", True), ("猫 - 副本.png", True), ("猫的副本.jpg", True), ("猫 - コピー.png", True),
    ("ComfyUI_05114_.png", False), ("copycat.png", False), ("2024-05-01.png", False), ("photocopy.png", False), ("", False),
])
def test_what_a_copy_is_named(name, is_copy):
    assert doubles._is_named_as_copy(name) is is_copy


def test_what_was_made_with_another_seed_is_only_alike(scanned):
    # It looks the same but was made on its own, so it is no copy: the program lets none of them go by itself.
    with scanned.get_db() as conn:
        conn.execute("UPDATE images SET metadata_json = '{\"_parsed\":{\"generation_params\":{\"seed\":18446744073709551615}}}' WHERE id = 1")
        conn.execute("UPDATE images SET metadata_json = '{\"_parsed\":{\"generation_params\":{\"seed\":7}}}' WHERE id = 2")
        conn.execute("UPDATE images SET metadata_json = '{\"_parsed\":{\"generation_params\":{\"seed\":7}}}' WHERE id = 3")
        conn.execute("UPDATE images SET metadata_json = 'damaged' WHERE id = 4")
    doubles.run_duplicate_scan(Job(), threshold=0.98, keep="largest")

    assert shown("same") == [[(3, True), (4, False)]]
    assert shown("alike") == [[(1, True), (2, False), (3, False)]], "a copy is in one of the two lists only"
    assert doubles.get_groups_page(kind="same")["summary"]["redundant_count"] == 1


@pytest.mark.parametrize("seeds, files", [
    (["1", "1", "1"], [[0, 1, 2]]), (["1", "2", "2", "1"], [[0, 3], [1, 2]]), ([None, "1", "1", "2"], [[0, 1, 2]]),
    (["1", None, "2"], [[0, 1]]), ([None, None], [[0, 1]]), (["1", "2"], []),
])
def test_files_of_one_picture_have_one_seed(seeds, files):
    apart = doubles._of_one_seed([{"id": place, "seed": seed} for place, seed in enumerate(seeds)])
    assert [[one["id"] for one in group] for group in apart] == files


def test_when_the_one_that_stays_is_gone_the_next_one_stays(scanned):
    with scanned.get_db() as conn:
        conn.execute("DELETE FROM images WHERE id = 1")

    assert shown(None) == [[(2, True), (3, False), (4, False)]]
