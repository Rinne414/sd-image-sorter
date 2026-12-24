"""Changing one field of a picture's info leaves every other one as the file has it.

The form of the large view showed seed, sampler, steps and CFG as empty (it
looked for them in the wrong place) and named the negative prompt with a word
the server did not know. Whoever changed the prompt there lost all of them:
a WebUI picture its whole settings line, a NovelAI one its negative prompt.
The page now says which fields nobody touched, and those stay to the letter.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from PIL import Image
from PIL.PngImagePlugin import PngInfo

SETTINGS = (
    "Steps: 28, Sampler: Euler a, Schedule type: Karras, CFG scale: 6.5, Seed: 12345, Size: 32x32, "
    "Model hash: abc123, Model: anima_v3, Clip skip: 2, Version: v1.10.1"
)
WEBUI = f"a cat,\nsitting <lora:style:0.8>\nNegative prompt: bad hands,\nblurry\n{SETTINGS}"
NAI = {
    "prompt": "a cat",
    "uc": "bad hands",
    "steps": 28,
    "sampler": "k_euler_ancestral",
    "seed": 111222333,
    "scale": 5.0,
    "width": 32,
    "height": 32,
    "v4_prompt": {
        "caption": {
            "base_caption": "a cat",
            "char_captions": [{"char_caption": "red collar", "centers": []}],
        }
    },
    "v4_negative_prompt": {
        "caption": {"base_caption": "bad hands", "char_captions": []}
    },
}
# What a page that knows nothing of these values has in its form.
EMPTY = {
    name: ""
    for name in (
        "prompt",
        "negative_prompt",
        "seed",
        "sampler",
        "steps",
        "cfg_scale",
        "model",
        "loras",
    )
}


def _picture(path: Path, chunks: dict[str, str]) -> Path:
    info = PngInfo()
    for key, value in chunks.items():
        info.add_text(key, value)
    Image.new("RGB", (32, 32), (10, 20, 30)).save(path, pnginfo=info)
    return path


def _edit(test_client, path: Path, changed: dict, **known) -> dict[str, str]:
    form = {**EMPTY, **known, **changed}
    response = test_client.post(
        "/api/image-metadata/save-edited",
        json={
            "source_path": str(path),
            "output_path": str(path),
            "format": "png",
            "metadata": form,
            "unchanged": [name for name in (*EMPTY, "size") if name not in changed],
            "allow_overwrite": True,
        },
    )
    assert response.status_code == 200, response.text
    assert response.json()["warnings"] == []
    with Image.open(path) as image:
        return {
            key: value for key, value in image.info.items() if isinstance(value, str)
        }


def _settings(text: str) -> set[str]:
    return {part.strip() for part in text.splitlines()[-1].split(",")}


# Not known to the page, or known in other words: the file's own words count.
@pytest.mark.parametrize("known", [{}, {"loras": "style", "model": "anima_v3.safetensors"}])
def test_a_new_prompt_leaves_the_rest_of_a_webui_picture(test_client, tmp_path, known):
    path = _picture(tmp_path / "webui.png", {"parameters": WEBUI})

    text = _edit(test_client, path, {"prompt": "a dog"}, **known)["parameters"]

    assert text.startswith("a dog\nNegative prompt: bad hands,\nblurry\nSteps: 28,")
    assert _settings(text) == _settings(SETTINGS)


def test_a_new_seed_leaves_both_prompts_of_a_webui_picture(test_client, tmp_path):
    path = _picture(tmp_path / "webui.png", {"parameters": WEBUI})

    text = _edit(test_client, path, {"seed": "7"})["parameters"]

    assert text.splitlines()[:-1] == WEBUI.splitlines()[:-1]
    assert _settings(text) == _settings(SETTINGS.replace("Seed: 12345", "Seed: 7"))


def test_a_field_somebody_emptied_is_gone(test_client, tmp_path):
    path = _picture(tmp_path / "webui.png", {"parameters": WEBUI})

    response = test_client.post(
        "/api/image-metadata/save-edited",
        json={
            "source_path": str(path),
            "output_path": str(path),
            "format": "png",
            "metadata": EMPTY,
            "unchanged": [name for name in (*EMPTY, "size") if name != "negative_prompt"],
            "allow_overwrite": True,
        },
    )

    assert response.status_code == 200, response.text
    with Image.open(path) as image:
        text = image.info["parameters"]
    assert "Negative prompt" not in text and "blurry" not in text
    assert "Seed: 12345" in text


def test_a_new_prompt_leaves_the_rest_of_a_novelai_picture(test_client, tmp_path):
    chunks = {"Comment": json.dumps(NAI), "Source": "NovelAI Diffusion V4.5 4BDE2A90"}
    path = _picture(tmp_path / "nai.png", chunks)

    after = _edit(test_client, path, {"prompt": "a dog"}, model="nai-diffusion-4-5")

    expected = json.loads(json.dumps(NAI))
    expected["prompt"] = "a dog"
    expected["v4_prompt"]["caption"]["base_caption"] = "a dog"
    assert json.loads(after["Comment"]) == expected
    assert after["Source"] == chunks["Source"]


def test_a_new_seed_leaves_the_characters_of_a_novelai_picture(test_client, tmp_path):
    path = _picture(tmp_path / "nai.png", {"Comment": json.dumps(NAI)})

    after = _edit(test_client, path, {"seed": "7"})

    assert json.loads(after["Comment"]) == {**NAI, "seed": 7}


def test_text_that_is_no_settings_block_is_not_read_as_one(test_client, tmp_path):
    path = _picture(tmp_path / "other.png", {"parameters": '{"prompt": "a cat"}'})

    text = _edit(test_client, path, {"seed": "7"}, prompt="a cat")["parameters"]

    assert text == "a cat\nSeed: 7"
