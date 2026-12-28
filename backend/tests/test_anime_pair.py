"""The anime pair: what the two models found, told once, with Wenaka's outlines where it is here."""

from __future__ import annotations

import pytest
from PIL import Image

from anime_pair import AnimePair, merge

SIZE = (1000, 1000)


def _region(name: str, box, *, outline: bool = False, confidence: float = 0.6, who: str = "") -> dict:
    region = {"class": name, "confidence": confidence, "box": list(box), "who": who}
    if outline:
        x1, y1, x2, y2 = box
        region["polygon"] = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]
    return region


def _names(regions) -> list:
    return sorted(region["who"] for region in regions)


def test_what_only_one_model_found_is_kept() -> None:
    outline = _region("dick", (100, 100, 200, 300), outline=True, who="outline")
    area = _region("pussy", (600, 600, 700, 700), who="area")

    assert _names(merge([outline], [area], [], SIZE)) == ["area", "outline"]


def test_an_outline_takes_the_place_of_a_box_of_its_size() -> None:
    outline = _region("dick", (100, 100, 200, 300), outline=True, who="outline")
    area = _region("dick", (95, 95, 210, 310), who="area")

    assert _names(merge([outline], [area], [], SIZE)) == ["outline"]


def test_a_small_outline_does_not_replace_the_area_around_it() -> None:
    nipple = _region("breasts", (300, 300, 320, 320), outline=True, who="nipple")
    chest = _region("breasts", (200, 200, 600, 450), who="chest")

    assert _names(merge([nipple], [chest], [], SIZE)) == ["chest"]


def test_a_box_of_another_part_is_left_alone() -> None:
    outline = _region("dick", (100, 100, 200, 300), outline=True, who="outline")
    area = _region("pussy", (100, 100, 200, 300), who="area")

    assert _names(merge([outline], [area], [], SIZE)) == ["area", "outline"]


def test_the_outlines_of_both_breasts_replace_the_one_box_around_them() -> None:
    chest = _region("breasts", (200, 200, 600, 450), who="chest")
    nipple = _region("breasts", (300, 300, 320, 320), outline=True, who="nipple")
    left = _region("breasts", (205, 205, 395, 445), outline=True, who="left")
    right = _region("breasts", (405, 205, 595, 445), outline=True, who="right")

    assert _names(merge([nipple], [chest], [left, right], SIZE)) == ["left", "right"]


@pytest.mark.parametrize("by_wenaka", [False, True])
def test_the_outline_of_one_breast_does_not_replace_the_box_around_both(by_wenaka: bool) -> None:
    chest = _region("breasts", (200, 200, 600, 450), who="chest")
    left = _region("breasts", (205, 205, 395, 445), outline=True, who="left")
    outlines, drawings = ([], [left]) if by_wenaka else ([left], [])

    assert _names(merge(outlines, [chest], drawings, SIZE)) == ["chest"]


def test_the_drawing_model_covers_nothing_the_pair_did_not_find() -> None:
    chest = _region("breasts", (200, 200, 600, 450), who="chest")
    elsewhere = _region("breasts", (700, 700, 900, 900), outline=True, who="elsewhere")
    other_part = _region("pussy", (300, 300, 400, 400), outline=True, who="other part")

    assert _names(merge([], [chest], [elsewhere, other_part], SIZE)) == ["chest"]


def test_an_outline_is_as_sure_as_the_find_it_draws() -> None:
    chest = _region("breasts", (200, 200, 600, 450), confidence=0.9, who="chest")
    left = _region("breasts", (205, 205, 395, 445), outline=True, confidence=0.3, who="left")
    right = _region("breasts", (405, 205, 595, 445), outline=True, confidence=0.4, who="right")

    assert [region["confidence"] for region in merge([], [chest], [left, right], SIZE)] == [0.9, 0.9]


class _Model:
    def __init__(self, regions):
        self.regions = regions
        self.asked: list = []
        self.model_path = "outline.onnx"
        self.session = object()
        self.runtime = None

    def detect_from_image(self, _image, conf_threshold, priority):
        self.asked.append(conf_threshold)
        return self.regions


def test_the_drawing_model_is_opened_only_when_there_is_something_to_draw() -> None:
    opened: list = []
    pair = AnimePair(_Model([]), _Model([]), lambda: opened.append(1))

    assert pair.detect_from_image(Image.new("RGB", SIZE), 0.5) == []
    assert opened == []


def test_a_drawing_model_that_does_not_open_leaves_the_find_as_it_is() -> None:
    tries: list = []

    def broken():
        tries.append(1)
        raise RuntimeError("ultralytics is not installed")

    area = _region("pussy", (600, 600, 700, 700), who="area")
    pair = AnimePair(_Model([]), _Model([area]), broken)

    for _ in range(2):
        assert _names(pair.detect_from_image(Image.new("RGB", SIZE), 0.5)) == ["area"]
    # Asked once, not for every picture of a batch.
    assert tries == [1]


def test_a_drawing_model_that_fails_on_a_picture_leaves_the_find_as_it_is() -> None:
    class Failing(_Model):
        def detect_from_image(self, _image, conf_threshold, priority):
            self.asked.append(conf_threshold)
            raise RuntimeError("out of memory")

    drawer = Failing([])
    area = _region("pussy", (600, 600, 700, 700), who="area")
    pair = AnimePair(_Model([]), _Model([area]), lambda: drawer)

    for _ in range(2):
        assert _names(pair.detect_from_image(Image.new("RGB", SIZE), 0.5)) == ["area"]
    # Too little memory for one picture says nothing about the next one.
    assert len(drawer.asked) == 2


def test_a_drawing_model_installed_later_is_used_without_a_restart() -> None:
    area = _region("dick", (100, 100, 300, 300), who="area")
    drawer = _Model([_region("dick", (105, 105, 295, 295), outline=True, who="drawing")])
    installed: list = []
    pair = AnimePair(_Model([]), _Model([area]), lambda: installed[0] if installed else None)
    picture = Image.new("RGB", SIZE)

    assert _names(pair.detect_from_image(picture, 0.5)) == ["area"]
    installed.append(drawer)
    assert _names(pair.detect_from_image(picture, 0.5)) == ["drawing"]


def test_both_models_get_the_place_of_the_slider() -> None:
    outline, area = _Model([]), _Model([])

    AnimePair(outline, area).detect_from_image(Image.new("RGB", SIZE), 0.35)

    assert (outline.asked, area.asked) == ([0.35], [0.35])
