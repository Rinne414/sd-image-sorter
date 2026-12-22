"""Make a set: saved progress per library, and an export that covers the right place."""

from __future__ import annotations

from pathlib import Path

import pytest
from PIL import Image, PngImagePlugin

SECRET = "make set secret prompt"


def _noise(size):
    return Image.effect_noise(size, 90).convert("RGB")


def _add(test_db, path: Path):
    return test_db.add_image(
        path=str(path), filename=path.name, prompt=SECRET, metadata_json="{}"
    )


def _folder(test_client, tmp_path, name=""):
    answer = test_client.post(
        "/api/make-set/folder", json={"folder": str(tmp_path / "ready"), "name": name}
    )
    assert answer.status_code == 200, answer.text
    return answer.json()


def _export(test_client, made, image_id, regions, number=1):
    return test_client.post(
        "/api/make-set/picture",
        json={"image_id": image_id, "regions": regions, "number": number, **made},
    )


def _changed_box(before: Image.Image, after: Image.Image):
    from PIL import ImageChops

    return ImageChops.difference(before.convert("RGB"), after.convert("RGB")).getbbox()


def test_progress_is_kept_and_unknown_fields_are_refused(test_client):
    assert test_client.get("/api/make-set").json() == {"state": None}
    state = {"step": "censor", "choice": {"5": "keep", "6": "drop"}, "order": [5],
             "boxes": {"5": [[1, 2, 3, 4]]}, "seen": [9], "name": "yuki"}
    assert test_client.patch("/api/make-set", json=state).status_code == 200
    kept = test_client.get("/api/make-set").json()["state"]
    assert {key: kept[key] for key in state} == state
    assert test_client.patch("/api/make-set", json={"prompt": "x"}).status_code == 400


def test_a_damaged_progress_file_is_set_aside_not_overwritten(test_client):
    from services import make_set_service

    path = make_set_service._path()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("{broken", encoding="utf-8")
    assert test_client.get("/api/make-set").json() == {"state": None}
    assert path.with_suffix(".json.damaged").read_text(encoding="utf-8") == "{broken"


def test_only_the_covered_area_changes_and_the_prompt_is_gone(test_client, test_db, tmp_path):
    source = tmp_path / "a.png"
    info = PngImagePlugin.PngInfo()
    info.add_text("parameters", SECRET)
    original = _noise((400, 300))
    original.save(source, pnginfo=info)
    made = _folder(test_client, tmp_path, "yuki")

    answer = _export(test_client, made, _add(test_db, source), [[100, 80, 180, 160]])

    assert answer.status_code == 200, answer.text
    out = Path(answer.json()["path"])
    assert out.name == f"{made['prefix']}001.png"
    assert SECRET.encode() not in out.read_bytes()
    x1, y1, x2, y2 = _changed_box(original, Image.open(out))
    assert x1 >= 100 and y1 >= 80 and x2 <= 180 and y2 <= 160
    assert (x2 - x1) > 70 and (y2 - y1) > 70
    assert SECRET.encode() in source.read_bytes()  # the original is untouched


def test_a_rotated_photo_is_covered_where_the_page_showed_it(test_client, test_db, tmp_path):
    source = tmp_path / "phone.jpg"
    exif = Image.Exif()
    exif[0x0112] = 6  # shown turned a quarter: 400x300 on disk, 300x400 on screen
    _noise((400, 300)).save(source, quality=95, exif=exif)
    image_id = _add(test_db, source)
    made = _folder(test_client, tmp_path)

    plain = _export(test_client, made, image_id, [], 1).json()["path"]
    covered = _export(test_client, made, image_id, [[8, 304, 104, 392]], 2).json()["path"]

    before, after = Image.open(plain), Image.open(covered)
    assert before.size == after.size == (300, 400)
    corner = (0, 296, 112, 400)
    assert _changed_box(before.crop(corner), after.crop(corner))
    # Nothing but JPEG's own neighbouring blocks may differ elsewhere.
    assert _changed_box(before.crop((120, 0, 300, 400)), after.crop((120, 0, 300, 400))) is None


@pytest.mark.parametrize("region", [[900, 900, 950, 950], [50, 50, 50, 90]])
def test_an_area_that_covers_nothing_is_an_error(test_client, test_db, tmp_path, region):
    source = tmp_path / "b.png"
    _noise((200, 200)).save(source)
    made = _folder(test_client, tmp_path)
    assert _export(test_client, made, _add(test_db, source), [region]).status_code == 422
    assert list(Path(made["folder"]).iterdir()) == []


def test_a_second_set_of_the_day_gets_its_own_folder(test_client, tmp_path):
    first, second = _folder(test_client, tmp_path, "yuki"), _folder(test_client, tmp_path, "yuki")
    assert Path(second["folder"]).name == Path(first["folder"]).name + "_2"
    assert second["prefix"] == first["prefix"]


def test_a_missing_original_says_so(test_client, test_db, tmp_path):
    source = tmp_path / "gone.png"
    _noise((50, 50)).save(source)
    image_id = _add(test_db, source)
    source.unlink()
    made = _folder(test_client, tmp_path)
    assert _export(test_client, made, image_id, []).status_code == 404


def test_a_16_bit_grey_picture_keeps_its_tones(test_client, test_db, tmp_path):
    import numpy as np

    source = tmp_path / "deep.png"
    Image.fromarray(np.full((40, 60), 20000, dtype="uint16")).save(source)
    made = _folder(test_client, tmp_path)

    answer = _export(test_client, made, _add(test_db, source), [])

    assert answer.status_code == 200, answer.text
    with Image.open(answer.json()["path"]) as out:
        assert out.convert("L").getextrema() == (77, 77)


def test_a_slash_in_the_name_stays_part_of_the_name(test_client, tmp_path):
    made = _folder(test_client, tmp_path, "v1.0/beta")
    assert made["prefix"].endswith("v1.0_beta")
    assert Path(made["folder"]).parent == tmp_path / "ready"
