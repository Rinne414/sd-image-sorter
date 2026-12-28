"""One slider for every detector: its middle is each detector's own best limit."""

from __future__ import annotations

import numpy as np
import pytest
from PIL import Image

import censor_scale
from censor import CensorDetector
from censor_scale import Scale
from nudenet_detector import NudeNetDetector


def _found(name: str, score: float) -> dict:
    return {"class": name, "confidence": score, "box": [0, 0, 10, 10]}


@pytest.mark.parametrize("best", [0.1, 0.238, 0.5, 0.9])
@pytest.mark.parametrize("strength", [0.0, 0.2, 0.5, 0.75, 1.0])
def test_a_score_at_the_limit_is_told_as_the_place_of_the_slider(best: float, strength: float) -> None:
    limit = censor_scale.raw_limit(best, strength)

    assert 0.0 <= limit <= 1.0
    assert censor_scale.on_slider(best, limit) == pytest.approx(strength)


def test_the_middle_of_the_slider_is_the_best_limit_of_the_class() -> None:
    scale = Scale({"pussy": 0.2})

    kept = scale.read([_found("pussy", 0.21), _found("pussy", 0.19)], 0.5)

    assert len(kept) == 1
    assert kept[0]["confidence"] == pytest.approx(0.5063, abs=0.001)


def test_a_class_nobody_measured_keeps_its_own_scores() -> None:
    kept = Scale({"pussy": 0.2}).read([_found("cum", 0.49), _found("cum", 0.51)], 0.5)

    assert [region["confidence"] for region in kept] == [0.51]


def test_a_closed_scale_reports_only_what_it_names() -> None:
    kept = censor_scale.ANIME_AREA.read(
        [
            _found("female breast covered", 0.99),
            _found("belly exposed", 0.99),
            _found("male breast exposed", 0.99),
            _found("female genitalia exposed", 0.2),
        ],
        0.5,
    )

    assert [region["class"] for region in kept] == ["pussy"]


@pytest.mark.parametrize("strength", [0.1, 0.35, 0.5, 0.8])
@pytest.mark.parametrize(
    "scale", [censor_scale.NUDENET, censor_scale.WENAKA, censor_scale.ANIME_AREA, censor_scale.AS_IT_IS]
)
def test_the_detector_is_asked_for_everything_that_is_kept(scale: Scale, strength: float) -> None:
    asked = scale.lowest(strength)

    for best in scale.best.values():
        assert asked <= censor_scale.raw_limit(best, strength)
    if scale.keeps_others:
        assert asked <= strength


def test_files_are_known_by_their_names() -> None:
    assert censor_scale.for_file("x/wenaka_yolov8s-seg.pt") is censor_scale.WENAKA
    assert censor_scale.for_file("x/deepghs_anime_censor_v1.0_s.onnx") is censor_scale.DEEPGHS
    assert censor_scale.for_file("x/miku_anime_seg_m.onnx") is censor_scale.ANIME_OUTLINE
    # The face guard has its own limit, and somebody's own model its own scores.
    assert censor_scale.for_file("x/deepghs_anime_face_v1.4_s.onnx") is censor_scale.AS_IT_IS
    assert censor_scale.for_file("x/my_own_model.onnx") is censor_scale.AS_IT_IS


class _OneBoxSession:
    """A YOLO answer with one box for the class with the given index and score."""

    def __init__(self, class_index: int, score: float, classes: int):
        # Two boxes, the second without a score: a single one would lose its axis.
        self._answer = np.zeros((1, 4 + classes, 2), dtype=np.float32)
        self._answer[0, :4, 0] = [320, 320, 100, 100]
        self._answer[0, 4 + class_index, 0] = score

    def run(self, _names, _inputs):
        return [self._answer]


@pytest.mark.parametrize(("model", "found"), [("deepghs_anime_censor_v1.0_s.onnx", 1), ("my_own_model.onnx", 0)])
def test_a_yolo_detector_uses_the_scale_of_its_file(model: str, found: int) -> None:
    detector = CensorDetector(model, classes=["breasts", "dick", "pussy"])
    detector.session = _OneBoxSession(2, 0.3, 3)
    detector.input_name = "images"

    regions = detector.detect_from_image(Image.new("RGB", (640, 640)), 0.5)

    assert len(regions) == found


GENITALIA, BREAST, FACE = 0, 1, 2


def _area_regions(*scores) -> list:
    """What the area model reports of boxes in one place; ``scores`` are (class index, score)."""
    detector = CensorDetector(
        "censora_anime_y11s_640.onnx", classes=["female genitalia exposed", "female breast exposed", "face"]
    )
    answer = np.zeros((1, 7, len(scores) + 1), dtype=np.float32)
    for at, (class_index, score) in enumerate(scores):
        answer[0, :4, at] = [320, 320, 100, 100]
        answer[0, 4 + class_index, at] = score
    detector.session = type("Session", (), {"run": lambda self, _names, _inputs: [answer]})()
    detector.input_name = "images"
    regions = detector.detect_from_image(Image.new("RGB", (640, 640)), 0.5)
    return sorted(region["class"] for region in regions)


def test_a_part_is_found_whatever_else_lies_in_the_same_place() -> None:
    assert _area_regions((GENITALIA, 0.6)) == ["pussy"]
    # Never reported, but surer.
    assert _area_regions((GENITALIA, 0.6), (FACE, 0.9)) == ["pussy"]
    # Surer, but under the limit of its own class.
    assert _area_regions((GENITALIA, 0.2), (BREAST, 0.25)) == ["pussy"]
    # Both count: whoever covers only one of them gets that one.
    assert _area_regions((GENITALIA, 0.4), (BREAST, 0.6)) == ["breasts", "pussy"]
    # The same part twice is still told once.
    assert _area_regions((GENITALIA, 0.6), (GENITALIA, 0.5)) == ["pussy"]


def test_a_box_goes_to_the_part_that_reaches_its_limit() -> None:
    """One box carries a score for every class; the highest one may be of a class that does not count."""
    detector = CensorDetector(
        "censora_anime_y11s_640.onnx", classes=["female genitalia exposed", "female breast exposed", "face"]
    )
    answer = np.zeros((1, 7, 2), dtype=np.float32)
    answer[0, :, 0] = [320, 320, 100, 100, 0.2, 0.25, 0.9]
    detector.session = type("Session", (), {"run": lambda self, _names, _inputs: [answer]})()
    detector.input_name = "images"

    regions = detector.detect_from_image(Image.new("RGB", (640, 640)), 0.5)

    assert [region["class"] for region in regions] == ["pussy"]


def test_nudenet_uses_its_own_limits() -> None:
    raw = [
        {"class": "FEMALE_GENITALIA_EXPOSED", "score": 0.3, "box": [0, 0, 10, 10]},
        {"class": "BUTTOCKS_EXPOSED", "score": 0.3, "box": [0, 0, 10, 10]},
    ]

    regions = NudeNetDetector()._filter_detections(raw, 0.5, exposed_only=True)

    assert [region["class"] for region in regions] == ["pussy"]
    assert regions[0]["confidence"] > 0.5
