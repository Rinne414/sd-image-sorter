"""A photo the camera turned leaves the program standing upright.

A phone stores the picture as the sensor saw it and adds a rotation mark. Every
file written from its pixels has to apply that mark once: a copy without
metadata lay on its side, and one that kept the mark beside upright pixels was
turned twice.
"""

from __future__ import annotations

import base64
import io
from pathlib import Path

import pytest
from PIL import Image, ImageOps

RED, BLUE = (220, 30, 30), (30, 30, 220)
STORED, UPRIGHT = (80, 40), (40, 80)
ORIENTATION, MAKER = 0x0112, 0x010F
TURNED = 6


def _write_photo(path: Path) -> Path:
    """Upright: 40 x 80, the upper half red, the lower half blue."""
    upright = Image.new("RGB", UPRIGHT, BLUE)
    upright.paste(RED, (0, 0, 40, 40))
    exif = Image.Exif()
    exif[ORIENTATION] = TURNED
    exif[MAKER] = "Phone"
    stored = upright.transpose(Image.Transpose.ROTATE_90)
    assert stored.size == STORED
    stored.save(path, quality=95, exif=exif.tobytes())
    return path


def _assert_upright(path: Path, *, top=RED) -> None:
    """As a viewer shows it: the rotation mark, if there still is one, applied."""
    with Image.open(path) as saved:
        shown = ImageOps.exif_transpose(saved).convert("RGB")
    assert shown.size == UPRIGHT
    for spot, wanted in (((20, 10), top), ((20, 70), BLUE)):
        assert all(abs(a - b) < 25 for a, b in zip(shown.getpixel(spot), wanted)), (spot, shown.getpixel(spot))


@pytest.fixture
def photo(test_db, tmp_path) -> tuple[int, Path]:
    path = _write_photo(tmp_path / "phone.jpg")
    return int(test_db.add_image(path=str(path), filename=path.name, metadata_json="{}")), path


def _save(test_client, route: str, image_id: int, folder: Path, **more) -> Path:
    body = {"original_image_id": image_id, "filename": "out", "output_folder": str(folder), **more}
    response = test_client.post(f"/api/censor/{route}", json=body)
    assert response.status_code == 200, response.text
    return Path(response.json()["output_path"])


WAYS = [("strip", "jpg"), ("keep", "jpg"), ("keep", "webp"), ("minimal", "jpg"), ("keep", "png")]


@pytest.mark.parametrize(("metadata", "fmt"), WAYS)
def test_covers_land_where_they_were_put_on_the_upright_picture(test_client, photo, tmp_path, metadata, fmt):
    operation = {
        "kind": "geometry_effect", "style": "black_bar", "block_size": 8, "blur_radius": 4,
        "regions": [{"box": [0, 0, 40, 20]}],
    }
    saved = _save(test_client, "save-operations", photo[0], tmp_path / "out",
                  operations=[operation], metadata_option=metadata, output_format=fmt)
    _assert_upright(saved, top=(0, 0, 0))


@pytest.mark.parametrize(("metadata", "fmt"), WAYS)
def test_the_canvas_of_the_editor_is_not_turned_again(test_client, photo, tmp_path, metadata, fmt):
    canvas = io.BytesIO()
    with Image.open(photo[1]) as source:
        ImageOps.exif_transpose(source).save(canvas, "PNG")
    data = "data:image/png;base64," + base64.b64encode(canvas.getvalue()).decode("ascii")
    saved = _save(test_client, "save-data", photo[0], tmp_path / "out",
                  image_data=data, metadata_option=metadata, output_format=fmt)
    _assert_upright(saved)


@pytest.mark.parametrize(("metadata", "fmt"), WAYS + [("strip", "original"), ("keep", "original")])
def test_a_picture_without_covers_is_exported_upright(test_client, photo, tmp_path, metadata, fmt):
    saved = _save(test_client, "save-original", photo[0], tmp_path / "out",
                  metadata_option=metadata, output_format=fmt)
    _assert_upright(saved)


def test_the_other_camera_data_is_kept(test_client, photo, tmp_path):
    saved = _save(test_client, "save-operations", photo[0], tmp_path / "out",
                  operations=[], metadata_option="keep", output_format="jpg")
    with Image.open(saved) as image:
        exif = image.getexif()
        assert exif.get(MAKER) == "Phone"
        assert exif.get(ORIENTATION, 1) == 1


@pytest.mark.parametrize("metadata", ["strip", "minimal", "keep"])
@pytest.mark.parametrize("has_watermark", [False, True])
def test_a_posting_copy_stands_upright(photo, tmp_path, metadata, has_watermark):
    from services.publish_service import _write_export_copy

    target = tmp_path / "copy.jpg"
    _write_export_copy(str(photo[1]), target, image_id=photo[0], metadata_option=metadata,
                       watermark=_watermark() if has_watermark else None)
    _assert_upright(target)


def _watermark():
    from services.watermark_service import TextWatermarkConfig

    return TextWatermarkConfig(enabled=True, text="x", position="center", opacity=10,
                               size_percent=2, margin_percent=2, color="#ffffff")


def test_a_watermarked_file_stands_upright(photo, tmp_path):
    from services.watermark_service import write_text_watermarked_copy

    target = tmp_path / "marked.jpg"
    write_text_watermarked_copy(str(photo[1]), str(target), _watermark())
    _assert_upright(target)


def test_a_chat_disguise_shows_the_picture_upright_and_asks_for_upright_boxes(photo):
    from services import disguise_service

    picture, _stem = disguise_service.load_library_picture(photo[0])
    assert picture.size == UPRIGHT

    class Detector:
        def detect(self, request):
            self.request = request
            return {"detections": []}

    detector = Detector()
    disguise_service.censor_detector(detector, photo[0], "legacy", "", 0.5, [])()
    assert detector.request.upright is True


def test_a_protected_file_opens_upright(photo, tmp_path):
    import obfuscation

    encoded = obfuscation.encode_image_bytes(photo[1].read_bytes(), "")
    target = tmp_path / "opened.png"
    target.write_bytes(obfuscation.decode_image_bytes(encoded, ""))
    _assert_upright(target)
