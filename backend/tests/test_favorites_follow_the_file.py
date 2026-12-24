"""A kept picture stays kept wherever its file goes, and a picture that was not kept does not become it."""

from __future__ import annotations

import pytest


def _add(test_db, path):
    return test_db.add_image(path=str(path), filename=path.name, generator="comfyui", width=8, height=8)


def _hearts(test_db):
    with test_db.get_db() as conn:
        return conn.execute("SELECT path_key, added_at FROM favorite_paths").fetchall()


def test_a_moved_picture_stays_kept_and_leaves_nothing_behind(test_db, tmp_path):
    kept, plain = _add(test_db, tmp_path / "a.png"), _add(test_db, tmp_path / "b.png")
    test_db.set_favorite(kept, True)
    since = _hearts(test_db)[0]["added_at"]

    test_db.update_image_path(kept, str(tmp_path / "forest" / "a.png"))
    test_db.update_image_path(plain, str(tmp_path / "forest" / "b.png"))

    assert test_db.get_favorite_source_ids() == [kept]
    hearts = _hearts(test_db)
    assert len(hearts) == 1 and "forest" in hearts[0]["path_key"] and hearts[0]["added_at"] == since

    # Taken back, and moved to where it already is.
    test_db.update_image_path(kept, str(tmp_path / "a.png"))
    test_db.update_image_path(kept, str(tmp_path / "a.png"))
    assert test_db.get_favorite_source_ids() == [kept]


def test_a_picture_that_takes_the_place_of_a_kept_one_brings_its_own_state(test_db, tmp_path):
    kept, other = _add(test_db, tmp_path / "in" / "a.png"), _add(test_db, tmp_path / "a.png")
    test_db.set_favorite(kept, True)

    # The kept file went missing; the record gives way to the file that is there now.
    test_db.update_image_path(other, str(tmp_path / "in" / "a.png"))

    assert test_db.get_favorite_source_ids() == []


def test_a_found_picture_is_still_kept(test_db, tmp_path):
    from db_images_write import reconnect_image_source_path

    kept = _add(test_db, tmp_path / "old" / "a.png")
    test_db.set_favorite(kept, True)
    reconnect_image_source_path(kept, str(tmp_path / "new" / "a.png"))
    assert test_db.get_favorite_source_ids() == [kept]


def test_case_counts_only_where_the_system_says_so(test_db):
    kept = test_db.add_image(path="/pics/A.png", filename="A.png", generator="comfyui", width=8, height=8)
    other = test_db.add_image(path="/pics/a.png", filename="a.png", generator="comfyui", width=8, height=8)
    if len({kept, other}) == 1:
        pytest.skip("this system does not tell the two paths apart")
    test_db.set_favorite(kept, True)
    test_db.update_image_path(kept, "/pics/forest/A.png")
    assert test_db.get_favorite_source_ids() == [kept]
