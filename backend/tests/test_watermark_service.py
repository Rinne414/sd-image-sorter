"""CPU-only tests for deterministic watermark transforms."""
from __future__ import annotations

import sys
from dataclasses import replace
from types import SimpleNamespace

import numpy as np
import pytest
from PIL import Image, ImageChops, ImageDraw

from services import text_fonts
from services.watermark_service import (
    TextWatermarkConfig,
    WatermarkRegion,
    WatermarkRemovalConfig,
    WatermarkServiceError,
    apply_text_watermark,
    apply_watermark_removal,
)


def _install_fake_cv2(monkeypatch: pytest.MonkeyPatch) -> None:
    """Stub OpenCV so runners without opencv-python still exercise removal logic."""

    def rectangle(mask, pt1, pt2, color, thickness=-1):  # noqa: ARG001
        x1, y1 = pt1
        x2, y2 = pt2
        mask[y1 : y2 + 1, x1 : x2 + 1] = color

    def inpaint(src, mask, radius, flags):  # noqa: ARG001
        out = np.array(src, copy=True)
        out[mask == 255] = (10, 20, 30)
        return out

    monkeypatch.setitem(
        sys.modules,
        "cv2",
        SimpleNamespace(
            INPAINT_NS=1,
            INPAINT_TELEA=0,
            rectangle=rectangle,
            inpaint=inpaint,
        ),
    )


def _text_config() -> TextWatermarkConfig:
    return TextWatermarkConfig(
        enabled=True,
        text="sample",
        position="bottom_right",
        opacity=80,
        size_percent=8,
        margin_percent=2,
        color="#FFFFFF",
    )


def test_text_watermark_is_deterministic_and_does_not_mutate_input() -> None:
    source = Image.new("RGB", (240, 160), (35, 55, 75))
    before = source.copy()

    first = apply_text_watermark(source, _text_config())
    second = apply_text_watermark(source, _text_config())

    assert source.tobytes() == before.tobytes()
    assert first.mode == "RGBA"
    assert first.tobytes() == second.tobytes()
    changed_box = ImageChops.difference(first.convert("RGB"), source).getbbox()
    assert changed_box is not None
    margin = round(min(source.size) * _text_config().margin_percent / 100)
    assert changed_box[2] <= source.width - margin
    assert changed_box[3] <= source.height - margin


def _marks(text: str) -> bytes:
    config = replace(_text_config(), text=text)
    return apply_text_watermark(Image.new("RGB", (480, 320), (35, 55, 75)), config).tobytes()


def _needs_fonts_for(text: str) -> None:
    try:
        text_fonts.text_runs(text, 24)
    except text_fonts.NoFontForText as exc:
        pytest.skip(f"no font here for {exc.characters}")


@pytest.mark.parametrize("text, other", [("阿测", "猫咪"), ("José", "Josà"), ("한글", "서울"), ("阿测 🐾", "阿测 🐱")])
def test_a_watermark_is_written_and_not_drawn_as_empty_boxes(text: str, other: str) -> None:
    # Pillow's own font drew one box for every character it does not know, so
    # two different names gave the same picture.
    _needs_fonts_for(text + other)

    assert _marks(text) != _marks(other)


def test_characters_nobody_sees_leave_no_box() -> None:
    # Text copied from a web page often brings a zero-width space along.
    assert _marks("hi\u200bthere\ufeff") == _marks("hithere")


def test_letters_that_would_come_out_backwards_are_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    text_fonts._has.cache_clear()
    monkeypatch.setattr(text_fonts.features, "check", lambda _name: False)

    with pytest.raises(text_fonts.NoFontForText) as caught:
        text_fonts.text_runs("a \u0645\u0631", 24)

    text_fonts._has.cache_clear()
    assert caught.value.characters == "\u0645\u0631"


def test_pieces_of_several_fonts_keep_the_margin(monkeypatch: pytest.MonkeyPatch) -> None:
    font = text_fonts._load(None, 13)
    monkeypatch.setattr(text_fonts, "text_runs", lambda _text, _size: [("one ", font), ("two", font)])
    source = Image.new("RGB", (240, 160), (35, 55, 75))

    result = apply_text_watermark(source, _text_config())

    box = ImageChops.difference(result.convert("RGB"), source).getbbox()
    margin = round(min(source.size) * _text_config().margin_percent / 100)
    assert box is not None and box[2] <= source.width - margin and box[3] <= source.height - margin
    assert box[2] - box[0] > 30


def test_a_character_no_font_has_is_named_before_anything_is_written(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(text_fonts, "SYSTEM_FONTS", ())

    with pytest.raises(WatermarkServiceError, match="阿测"):
        replace(_text_config(), text="me 阿测")


def test_text_watermark_disabled_returns_a_copy() -> None:
    source = Image.new("RGBA", (32, 32), (1, 2, 3, 4))
    config = TextWatermarkConfig(
        enabled=False,
        text="",
        position="bottom_right",
        opacity=80,
        size_percent=8,
        margin_percent=2,
        color="#FFFFFF",
    )

    result = apply_text_watermark(source, config)

    assert result is not source
    assert result.mode == source.mode
    assert result.tobytes() == source.tobytes()


def test_watermark_region_rejects_out_of_bounds_geometry() -> None:
    with pytest.raises(WatermarkServiceError, match="within 0..10000"):
        WatermarkRegion(x=9000, y=0, width=2000, height=1000)


def test_watermark_removal_requires_at_least_one_region_when_enabled() -> None:
    with pytest.raises(WatermarkServiceError, match="at least one region"):
        WatermarkRemovalConfig(
            enabled=True,
            method="telea",
            radius=3,
            padding_percent=2,
            regions=(),
        )


def test_watermark_removal_changes_only_requested_region(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _install_fake_cv2(monkeypatch)
    source = Image.new("RGB", (180, 120), (120, 120, 120))
    draw = ImageDraw.Draw(source)
    draw.rectangle((132, 90, 174, 111), fill=(255, 255, 255))
    before = source.copy()
    config = WatermarkRemovalConfig(
        enabled=True,
        method="telea",
        radius=3,
        padding_percent=0,
        regions=(WatermarkRegion(x=7300, y=7500, width=2400, height=1800),),
    )

    result = apply_watermark_removal(source, config)

    assert source.tobytes() == before.tobytes()
    assert result.size == source.size
    assert result.mode == "RGB"
    outside = ImageChops.difference(result.crop((0, 0, 120, 80)), before.crop((0, 0, 120, 80)))
    assert outside.getbbox() is None
    assert ImageChops.difference(result, before).getbbox() is not None


def _marked_box(size: tuple[int, int], config: TextWatermarkConfig) -> tuple[int, int, int, int]:
    source = Image.new("RGB", size, (35, 55, 75))
    return ImageChops.difference(apply_text_watermark(source, config).convert("RGB"), source).getbbox()


@pytest.mark.parametrize("position", ["bottom_right", "top_left", "center"])
def test_a_text_wider_than_the_picture_is_written_smaller_instead_of_cut_off(position) -> None:
    config = replace(_text_config(), text="a name that is far too long for one line", size_percent=20, position=position)

    left, _top, right, _bottom = _marked_box((600, 800), config)

    margin = round(600 * config.margin_percent / 100)
    assert left >= margin - 1
    assert right <= 600 - margin + 1
    assert right - left > 400


def test_a_text_that_fits_keeps_its_size() -> None:
    small = _marked_box((600, 800), _text_config())
    large = _marked_box((600, 800), replace(_text_config(), size_percent=16))

    assert (large[3] - large[1]) == pytest.approx(2 * (small[3] - small[1]), rel=0.15)
