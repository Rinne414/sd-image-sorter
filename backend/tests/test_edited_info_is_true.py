"""Editing a picture's info: what was emptied is gone, what stays is said, and undo is exact.

A cleared prompt used to stay in the file in three ways: in the characters'
prompts of a NovelAI record, in the copy NovelAI and WebUI hide in the pixels,
and in the workflow of a ComfyUI picture, the last without a word about it.
"""

from __future__ import annotations

import gzip
import json
from pathlib import Path

import pytest
from PIL import Image
from PIL.PngImagePlugin import PngInfo

from metadata_parser import MetadataParser
from metadata_parser.png_stealth import probe_pillow_stealth_signature

SECRET = "zebrasecret"
CHARACTER = "charactersecret"


def _nai_record() -> dict:
    def caption(base: str, character: str) -> dict:
        return {"caption": {"base_caption": base, "char_captions": [{"char_caption": character}]}}

    return {
        "prompt": f"{SECRET}, 1girl",
        "uc": "bad",
        "steps": 28,
        "scale": 5,
        "seed": 7,
        "sampler": "k_euler",
        "v4_prompt": caption(f"{SECRET}, 1girl", CHARACTER),
        "v4_negative_prompt": caption("bad", "negativesecret"),
    }


def _hide_in_pixels(image: Image.Image, chunks: dict) -> Image.Image:
    packed = gzip.compress(json.dumps(chunks).encode())
    raw = b"stealth_pngcomp" + (len(packed) * 8).to_bytes(4, "big") + packed
    bits = [(byte >> shift) & 1 for byte in raw for shift in range(7, -1, -1)]
    rgba = image.convert("RGBA")
    pixels = rgba.load()
    for index, bit in enumerate(bits):
        x, y = divmod(index, rgba.height)
        red, green, blue, _alpha = pixels[x, y]
        pixels[x, y] = (red, green, blue, 254 | bit)
    return rgba


def _picture(path: Path, chunks: dict, hidden: dict | None = None) -> Path:
    image = Image.new("RGB", (160, 160), (200, 120, 80))
    if hidden:
        image = _hide_in_pixels(image, hidden)
    info = PngInfo()
    for key, value in chunks.items():
        info.add_text(key, value)
    image.save(path, pnginfo=info)
    return path


def _save(test_client, source: Path, output: Path, metadata: dict, *, overwrite: bool = False) -> dict:
    response = test_client.post(
        "/api/image-metadata/save-edited",
        json={
            "source_path": str(source),
            "output_path": str(output),
            "format": output.suffix.lstrip("."),
            "metadata": metadata,
            "allow_overwrite": overwrite,
        },
    )
    assert response.status_code == 200, response.text
    return response.json()


def _nai_chunks() -> dict:
    return {
        "Title": "NovelAI generated image",
        "Software": "NovelAI",
        "Description": f"{SECRET}, 1girl",
        "Comment": json.dumps(_nai_record()),
    }


@pytest.mark.parametrize("suffix", ["png", "webp"])
@pytest.mark.parametrize("has_text", [True, False], ids=["text and pixels", "pixels only"])
def test_an_emptied_novelai_prompt_is_nowhere_in_the_file(
    test_client, tmp_path: Path, suffix: str, has_text: bool
) -> None:
    source = _picture(tmp_path / "src.png", _nai_chunks() if has_text else {}, _nai_chunks())
    output = tmp_path / f"out.{suffix}"

    _save(test_client, source, output, {"prompt": "", "negative_prompt": ""})

    with Image.open(output) as saved:
        saved.load()
        texts = str(saved.info)
        assert probe_pillow_stealth_signature(saved) is None
    read = str(MetadataParser().parse(str(output)))
    for word in (SECRET, CHARACTER, "negativesecret"):
        assert word not in texts
        assert word not in read


def _with_comment(path: Path, comment: str, *, description: str = "") -> Path:
    image = Image.new("RGB", (160, 160), (90, 160, 120))
    exif = image.getexif()
    exif.get_ifd(0x8769)[0x9286] = b"UNICODE\x00" + comment.encode("utf-16-be")
    if description:
        exif[0x010E] = description
    image.save(path, exif=exif.tobytes())
    return path


SETTINGS = f"{SECRET}, 1girl\nNegative prompt: bad\nSteps: 20, Sampler: Euler, CFG scale: 5, Seed: 1"


@pytest.mark.parametrize("suffix", ["jpg", "webp"])
@pytest.mark.parametrize(
    "comment", [SETTINGS, json.dumps(_nai_record())], ids=["webui", "novelai"]
)
def test_an_edit_of_a_jpg_or_webp_counts(test_client, tmp_path: Path, suffix: str, comment: str) -> None:
    source = _with_comment(tmp_path / f"src.{suffix}", comment, description=SETTINGS)

    emptied = tmp_path / f"emptied.{suffix}"
    _save(test_client, source, emptied, {"prompt": "", "negative_prompt": ""})
    read = str(MetadataParser().parse(str(emptied)))
    assert SECRET not in read and CHARACTER not in read

    edited = tmp_path / f"edited.{suffix}"
    _save(test_client, source, edited, {"prompt": "一片蓝天, blue sky", "negative_prompt": "bad", "steps": 20})
    read = MetadataParser().parse(str(edited))
    assert read["prompt"] == "一片蓝天, blue sky"
    assert SECRET not in str(read)


def test_a_comment_in_the_unusual_place_is_edited_too(test_client, tmp_path: Path) -> None:
    source = tmp_path / "src.jpg"
    image = Image.new("RGB", (160, 160), (90, 160, 120))
    exif = image.getexif()
    exif[0x9286] = b"UNICODE\x00" + SETTINGS.encode("utf-16-be")
    image.save(source, exif=exif)
    assert SECRET in MetadataParser().parse(str(source))["prompt"]

    body = _save(test_client, source, tmp_path / "out.jpg", {"prompt": "", "negative_prompt": ""})

    assert SECRET not in str(MetadataParser().parse(str(tmp_path / "out.jpg")))
    assert "old_prompt_still_read" not in [entry["code"] for entry in body["warning_codes"]]


def test_an_old_prompt_in_a_place_nobody_knew_of_is_said(
    test_client, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from services.image import serving

    monkeypatch.setattr(serving, "_prompt_in", lambda _path: "old words")
    source = _picture(tmp_path / "src.png", {"parameters": "old words\nSteps: 20"})

    body = _save(test_client, source, tmp_path / "out.png", {"prompt": "new words", "steps": 20})

    assert {"code": "old_prompt_still_read", "params": {}} in body["warning_codes"]


def test_a_workflow_kept_in_a_webp_is_said_and_a_camera_caption_stays(test_client, tmp_path: Path) -> None:
    graph = json.dumps({"6": {"class_type": "CLIPTextEncode", "inputs": {"text": SECRET}}})
    source = _with_comment(tmp_path / "src.webp", graph, description="Holiday at the sea")

    body = _save(test_client, source, tmp_path / "out.webp", {"prompt": "", "negative_prompt": ""})

    assert {"code": "record_preserved", "params": {"keys": ["UserComment"]}} in body["warning_codes"]
    with Image.open(tmp_path / "out.webp") as saved:
        assert saved.getexif()[0x010E] == "Holiday at the sea"


def test_an_edit_counts_when_the_prompt_was_only_in_the_pixels(test_client, tmp_path: Path) -> None:
    source = _picture(tmp_path / "src.png", {}, _nai_chunks())
    output = tmp_path / "out.png"

    _save(test_client, source, output, {"prompt": "blue sky", "negative_prompt": "bad"})

    read = MetadataParser().parse(str(output))
    assert read["prompt"] == "blue sky"
    assert read["generator"] == "nai"
    with Image.open(output) as saved:
        record = json.loads(saved.info["Comment"])
    assert record["steps"] == 28
    assert record["v4_prompt"]["caption"]["char_captions"] == [{"char_caption": CHARACTER}]


def test_a_picture_without_a_hidden_copy_keeps_its_pixels(test_client, tmp_path: Path) -> None:
    source = _picture(tmp_path / "src.png", {"parameters": "1girl\nSteps: 20"})
    output = tmp_path / "out.png"

    _save(test_client, source, output, {"prompt": "edited"})

    with Image.open(source) as before, Image.open(output) as after:
        assert before.tobytes() == after.tobytes()


def test_an_emptied_prompt_that_stays_in_the_workflow_is_said(test_client, tmp_path: Path) -> None:
    graph = {"6": {"class_type": "CLIPTextEncode", "inputs": {"text": SECRET}}}
    source = _picture(
        tmp_path / "src.png", {"prompt": json.dumps(graph), "workflow": json.dumps({"nodes": []})}
    )

    body = _save(test_client, source, tmp_path / "out.png", {"prompt": "", "negative_prompt": ""})

    assert {"code": "record_preserved", "params": {"keys": ["prompt", "workflow"]}} in body["warning_codes"]


def test_undo_brings_back_the_very_same_file(test_client, tmp_path: Path) -> None:
    source = _picture(tmp_path / "src.png", _nai_chunks(), _nai_chunks())
    before = source.read_bytes()

    body = _save(test_client, source, source, {"prompt": "", "negative_prompt": ""}, overwrite=True)
    assert source.read_bytes() != before

    undone = test_client.post("/api/image-metadata/undo-edit", json={"undo_token": body["undo_token"]})
    assert undone.status_code == 200, undone.text
    assert undone.json()["output_path"] == str(source)
    assert source.read_bytes() == before

    again = test_client.post("/api/image-metadata/undo-edit", json={"undo_token": body["undo_token"]})
    assert again.status_code == 404


def test_a_new_file_has_nothing_to_undo(test_client, tmp_path: Path) -> None:
    source = _picture(tmp_path / "src.png", _nai_chunks())

    body = _save(test_client, source, tmp_path / "out.png", {"prompt": "blue sky"})

    assert body["undo_token"] is None


def test_only_the_last_edits_can_be_taken_back(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from services import edited_originals

    monkeypatch.setattr(edited_originals, "MOST_KEPT", 2)
    monkeypatch.setattr(edited_originals, "_kept", {})
    picture = _picture(tmp_path / "src.png", {})
    tokens = [edited_originals.keep(picture) for _ in range(3)]

    assert edited_originals.take(tokens[0]) is None
    kept = [edited_originals.take(token) for token in tokens[1:]]
    assert [path for path, _copy in kept] == [picture, picture]
    assert all(copy.read_bytes() == picture.read_bytes() for _path, copy in kept)
