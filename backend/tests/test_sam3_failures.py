"""A run of SAM 3 that failed must never look like "nothing found": something would stay uncovered."""

import sys
from types import SimpleNamespace

import pytest
from PIL import Image

import sam3_refiner
from services import censor_service

BROKEN = '[WinError 127] Error loading "cudnn_cnn64_9.dll" or one of its dependencies.'


@pytest.fixture
def picture(test_client, tmp_path):
    path = tmp_path / "picture.png"
    Image.new("RGB", (64, 64), "white").save(path)
    return test_client.test_db.add_image(
        path=str(path), filename="picture.png", metadata_json="{}"
    )


@pytest.fixture
def broken(monkeypatch):
    """The real refiner, whose model does not load."""

    def fail(*_args, **_more):
        raise OSError(BROKEN)

    refiner = sam3_refiner.SAM3Refiner()
    monkeypatch.setattr(refiner, "_run_segmentation", fail)
    monkeypatch.setitem(
        sys.modules, "sam3_refiner", SimpleNamespace(get_sam3_refiner=lambda: refiner)
    )
    monkeypatch.setattr(
        censor_service,
        "get_model_health",
        lambda: {"censor": {"sam3": {"available": True, "message": "ready"}}},
    )


@pytest.mark.parametrize(
    ("endpoint", "body"),
    [
        ("segment-text", {"text_prompt": "hand"}),
        ("refine-mask", {"box": [4, 4, 20, 20]}),
    ],
)
def test_the_reason_reaches_the_user(test_client, picture, broken, endpoint, body):
    answer = test_client.post(
        f"/api/censor/{endpoint}", json={"image_id": picture, **body}
    )

    assert answer.status_code == 503
    assert "nothing was covered" in answer.text and "cudnn_cnn64_9.dll" in answer.text


def test_a_batch_names_the_boxes_nobody_looked_at(test_client, picture, broken):
    answer = test_client.post(
        "/api/censor/batch-refine-mask",
        json={"items": [{"image_id": picture, "box": [4, 4, 20, 20]}]},
    ).json()

    assert (answer["refined"], answer["fallback"], answer["failed"]) == (0, 0, 1)
    assert "nothing was covered" in answer["errors"][0]["error"]
