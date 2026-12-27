"""Caption files that Notepad saved as "ANSI" or "Unicode" on a Chinese Windows are read, not refused or garbled."""

from __future__ import annotations

from pathlib import Path

import pytest
from PIL import Image

from metadata_parser import MetadataParser
from services.dataset_sidecar import read_dataset_sidecar
from utils import text_files

TEXT = "一个女孩, 长发, 1girl, 站在樱花树下"


@pytest.fixture(params=["cp1252", "utf-8", "cp936"])
def page(request: pytest.FixtureRequest, monkeypatch: pytest.MonkeyPatch) -> str:
    monkeypatch.setattr(text_files.locale, "getencoding", lambda: request.param)
    return request.param


@pytest.mark.parametrize("coding", ["utf-8", "utf-8-sig", "gbk", "utf-16"])
def test_a_chinese_caption_reads_the_same_in_every_coding(page: str, coding: str, tmp_path: Path) -> None:
    picture = tmp_path / "one.png"
    Image.new("RGB", (32, 32)).save(picture)
    picture.with_suffix(".txt").write_bytes(TEXT.encode(coding))

    assert read_dataset_sidecar(str(picture), 1 << 20) == TEXT
    assert MetadataParser()._load_one_sidecar(picture.with_suffix(".txt"))["sidecar_caption"] == TEXT


@pytest.mark.parametrize(
    "code_page, text",
    [("cp1252", "café, naïve, 1girl"), ("cp932", "白髪の少女、桜"), ("cp950", "一個女孩, 長髮")],
)
def test_text_in_the_code_page_of_the_computer_is_read(
    code_page: str, text: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(text_files.locale, "getencoding", lambda: code_page)

    assert text_files.decode_text(text.encode(code_page)) == text


def test_traditional_chinese_is_read_where_the_code_page_does_not_tell(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(text_files.locale, "getencoding", lambda: "utf-8")

    assert text_files.decode_text("一個女孩, 長髮".encode("big5")) == "一個女孩, 長髮"


def test_the_gallery_keeps_one_kind_of_line_end(tmp_path: Path) -> None:
    caption = tmp_path / "one.txt"
    caption.write_bytes("一个女孩\r\n长发\r\n".encode("gbk"))

    assert MetadataParser()._load_one_sidecar(caption)["sidecar_caption"] == "一个女孩\n长发"


def test_what_is_no_text_is_refused_for_an_export_and_shown_with_marks_in_the_gallery(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(text_files.locale, "getencoding", lambda: "utf-8")
    picture = tmp_path / "one.png"
    picture.with_suffix(".txt").write_bytes(b"1girl \xff\xff")

    with pytest.raises(ValueError, match="save it as UTF-8"):
        read_dataset_sidecar(str(picture), 1 << 20)
    assert MetadataParser()._load_one_sidecar(picture.with_suffix(".txt"))["sidecar_caption"].startswith("1girl ")
