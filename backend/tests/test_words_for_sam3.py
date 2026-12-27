"""SAM 3 only reads English: what people type in Chinese or Japanese is said in English."""

from __future__ import annotations

import numpy as np
import pytest
from PIL import Image

from services.censor import words_for_sam3


@pytest.mark.parametrize(
    ("typed", "asked"),
    [
        ("头发", "hair"),
        ("頭髮", "hair"),
        ("髪", "hair"),
        ("帽子", "hat"),
        ("脸", "face"),
        ("手", "hand"),
        ("人", "person"),
        ("女孩", "girl"),
        ("眼镜", "glasses"),
        ("包", "bag"),
        ("手机", "cellphone"),
        ("水印", "watermark"),
        ("文字", "text"),
        ("红色帽子", "red hat"),
        ("红色的衣服", "red clothes"),
        ("裸露的胸部", "exposed breasts"),
        ("露出的乳頭", "exposed nipple"),
        ("tattoo on arm", "tattoo on arm"),
    ],
)
def test_a_word_is_said_in_english(typed, asked):
    assert words_for_sam3.read(typed) == [(typed, asked)]


def test_several_words_are_several_things():
    assert words_for_sam3.read("脸、手, hat；脸\n") == [
        ("脸", "face"),
        ("手", "hand"),
        ("hat", "hat"),
    ]


def test_a_word_the_list_does_not_have_is_named():
    with pytest.raises(words_for_sam3.UnknownWord, match="龘龘龘.*English"):
        words_for_sam3.read("脸、龘龘龘")


@pytest.fixture
def picture(test_db, tmp_path):
    path = tmp_path / "somebody.png"
    Image.new("RGB", (40, 30), "white").save(path)
    return test_db.add_image(path=str(path), filename=path.name, metadata_json="{}")


@pytest.fixture
def sam3(monkeypatch):
    """A SAM 3 that finds the left half for "hair" and the right half for "hat"."""
    import sam3_refiner

    asked = []

    class Refiner:
        def segment_by_text(self, image, text_prompt, **_more):
            asked.append(text_prompt)
            mask = np.zeros((image.height, image.width), dtype=np.uint8)
            if text_prompt == "hair":
                mask[:, :20] = 1
            elif text_prompt == "hat":
                mask[:, 30:] = 1
            else:
                return None
            return mask

        def detect_privacy_regions(self, image, prompts=None, **_more):
            asked.extend(prompts)
            return []

    monkeypatch.setattr(sam3_refiner, "get_sam3_refiner", Refiner)
    monkeypatch.setattr(
        "services.censor_service.get_model_health",
        lambda: {"censor": {"sam3": {"available": True, "message": ""}}},
    )
    return asked


def _segment(client, picture, words):
    return client.post(
        "/api/censor/segment-text", json={"image_id": picture, "text_prompt": words}
    )


def test_segment_by_text_covers_every_word_and_says_what_it_looked_for(
    test_client, picture, sam3
):
    import base64
    import io

    answer = _segment(test_client, picture, "头发、帽子、鞋子").json()

    assert sam3 == ["hair", "hat", "shoes"]
    assert answer["status"] == "ok"
    assert answer["searched"] == [
        {"typed": "头发", "asked": "hair", "is_found": True},
        {"typed": "帽子", "asked": "hat", "is_found": True},
        {"typed": "鞋子", "asked": "shoes", "is_found": False},
    ]
    mask = Image.open(
        io.BytesIO(base64.b64decode(answer["mask"].split(",")[-1]))
    ).getchannel("A")
    assert [mask.getpixel((x, 5)) for x in (5, 25, 35)] == [255, 0, 255]


def test_nothing_found_names_the_english_word(test_client, picture, sam3):
    answer = _segment(test_client, picture, "鞋子").json()

    assert answer["status"] == "no_match" and answer["mask"] is None
    assert answer["searched"] == [
        {"typed": "鞋子", "asked": "shoes", "is_found": False}
    ]


def test_an_unknown_word_is_no_empty_answer(test_client, picture, sam3):
    answer = _segment(test_client, picture, "龘龘龘")

    assert answer.status_code == 400 and "龘龘龘" in answer.text
    assert sam3 == []


def test_detection_with_typed_words_asks_in_english_and_keeps_the_typed_name(
    test_client, picture, sam3
):
    answer = test_client.post(
        "/api/censor/detect",
        json={
            "image_id": picture,
            "model_type": "sam3",
            "text_prompts": ["帽子", "face"],
        },
    )

    assert answer.status_code == 200, answer.text
    assert sam3 == [
        {"prompt": "hat", "class": "帽子"},
        {"prompt": "face", "class": "face"},
    ]

    refused = test_client.post(
        "/api/censor/detect",
        json={"image_id": picture, "model_type": "sam3", "text_prompts": ["龘龘龘"]},
    )
    assert refused.status_code == 400 and "龘龘龘" in refused.text
