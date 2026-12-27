"""The preview of the watermark shows what the export will write, on the picture the export would take."""

from __future__ import annotations

import io

import pytest
from PIL import Image, ImageChops

import database as db

MARK = {
    "enabled": True, "text": "@name", "position": "bottom_right", "opacity": 100,
    "size_percent": 10, "margin_percent": 2, "color": "#FFFFFF",
}


@pytest.fixture
def pictures(test_client, tmp_path):
    """One wide picture lying on its side in the file, its censored version, and one file that is no picture."""
    folder = tmp_path / "pictures"
    folder.mkdir()
    turned = Image.Exif()
    turned[0x0112] = 6
    Image.new("RGB", (1600, 1200), (20, 60, 100)).save(folder / "one.jpg", exif=turned)
    Image.new("RGB", (1200, 1600), (100, 20, 20)).save(folder / "one_censored.png")
    (folder / "broken.png").write_bytes(b"no picture")
    with db.get_db() as conn:
        for number, name in ((1, "one.jpg"), (2, "broken.png")):
            conn.execute(
                "INSERT INTO images (id, path, filename, width, height, file_size) VALUES (?, ?, ?, 1200, 1600, 10)",
                (number, str(folder / name), name),
            )
    return folder


def _ask(client, item: dict, **mark):
    return client.post("/api/publish/watermark-preview", json={"item": item, "watermark": {**MARK, **mark}})


def _picture(answer) -> Image.Image:
    assert answer.status_code == 200, answer.text
    assert answer.headers["content-type"] == "image/jpeg"
    return Image.open(io.BytesIO(answer.content)).convert("RGB")


def _box(picture: Image.Image) -> tuple[float, ...]:
    """Where the text stands, in parts of the picture."""
    ground = Image.new("RGB", picture.size, picture.getpixel((5, 5)))
    changed = ImageChops.difference(picture, ground).convert("L").point(lambda value: 255 if value > 60 else 0)
    width, height = picture.size
    left, top, right, bottom = changed.getbbox()
    return left / width, top / height, right / width, bottom / height


def test_the_preview_looks_like_the_exported_copy(test_client, pictures, tmp_path):
    shown = _picture(_ask(test_client, {"image_id": 1}))
    answer = test_client.post("/api/publish/export", json={
        "items": [{"image_id": 1}], "output_folder": str(tmp_path / "out"), "watermark": MARK,
    })
    assert answer.status_code == 200 and not answer.json()["errors"], answer.text
    with Image.open(tmp_path / "out" / "01.jpg") as opened:
        exported = opened.convert("RGB")

    assert shown.height > shown.width and exported.size == (1200, 1600)
    assert _box(shown) == pytest.approx(_box(exported), abs=0.01)


def test_the_censored_version_is_shown_when_it_is_the_one_that_goes_out(test_client, pictures):
    red, _green, blue = _picture(_ask(test_client, {"image_id": 1, "use_censored": True})).getpixel((5, 5))
    assert red > blue


def test_nothing_is_written(test_client, pictures):
    before = {path.name: path.stat().st_mtime_ns for path in pictures.iterdir()}
    _picture(_ask(test_client, {"image_id": 1}))
    assert {path.name: path.stat().st_mtime_ns for path in pictures.iterdir()} == before


@pytest.mark.parametrize(
    ("item", "mark", "status"),
    [
        ({"image_id": 99}, {}, 404),
        ({"image_id": 2, "use_censored": True}, {}, 404),
        ({"image_id": 2}, {}, 400),
        ({"image_id": 1}, {"text": "\U0001f600\ufffe"}, 400),
        ({"image_id": 1}, {"text": "  "}, 400),
    ],
)
def test_what_cannot_be_shown_says_why(test_client, pictures, item, mark, status):
    answer = _ask(test_client, item, **mark)
    assert answer.status_code == status, answer.text
    assert answer.json()
