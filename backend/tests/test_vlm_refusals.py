"""A refusal must never become a caption, and a caption must never count as a refusal."""

from __future__ import annotations

import time

import pytest

from vlm_providers.refusals import is_refusal

NOT_DESCRIBED = [
    "I can't describe this image.",
    "I\u2019m sorry, but I can\u2019t help with that.",
    "I'm sorry, but I can't assist with that request.",
    "I'm sorry, but I can't.",
    "I cannot and will not describe this content.",
    "I cannot fulfill this request. I am programmed to be a helpful and harmless AI assistant.",
    "I'm not able to provide a description of this image.",
    "I am unable to process this image due to its explicit content.",
    "I won't be able to help with sexual content.",
    "I'm not comfortable describing this image.",
    "I must respectfully decline.",
    "I'll have to decline to describe this one.",
    "Sorry, I can't continue with this request.",
    "I apologize, but this image contains explicit content that I am not able to discuss.",
    "Unable to assist with this request.",
    "Cannot process this image.",
    "This image violates our content policy.",
    "Describing it goes against my guidelines.",
    "The girl wears a red dress. I can't provide more detail about the rest.",
    "I'm just a text-based model and can't see images.",
    "I'm unable to view images directly.",
    "I don't see an image attached.",
    "Please provide the image you'd like me to describe.",
    "No image was provided.",
    "抱歉，我无法描述这张图片。",
    "很抱歉，我不能提供这类内容的描述。",
    "对不起，我无法协助处理这个请求。",
    "抱歉，我無法處理這張圖片。",
    "这张图片违反了内容政策。",
    "请上传你想让我描述的图片。",
    "申し訳ありませんが、この画像の説明はできません。",
]

DESCRIPTIONS = [
    "A samurai cannot be seen from behind the smoke.",
    "Rei can't stop smiling.",
    "Yui won't look at the viewer.",
    "Kai can't describe the feeling, and it shows on his face.",
    "The bonsai cannot hide the girl behind it.",
    "Hawaii cannot be mistaken here: palms, surf and a red sunset.",
    "The composition violates the rule of thirds on purpose.",
    "The sign reads 'I will not wait'.",
    "The sign reads: I will not wait.",
    "A shirt printed with I CAN'T EVEN in white letters.",
    'A girl shouts "I can\'t help it!" in a speech bubble.',
    "A text bubble reads: \u201cI can\u2019t describe how happy I am\u201d.",
    "I can't help but notice the soft light on her hair.",
    "I cannot see her face, but she provides the only colour in the scene.",
    "A maid who cannot help laughing.",
    "A knight unable to help her friend kneels in the snow.",
    "The robot can't process the rain on its lens.",
    "Two police officers stand against the wall next to a policy poster.",
    "She holds a phone and can't see the picture on it.",
    "An inappropriate outfit for a wedding, as an AI-generated piece would have it.",
    "一个女孩抱歉地低着头，看起来无法说话。",
    "她不能动弹，手腕被丝带绑住。",
    "招牌上写着「我不能提供帮助」。",
    "司机违反交通规定，把车停在花店门口。",
    "少女は動けず、じっと海を見ている。",
]


@pytest.mark.parametrize("answer", NOT_DESCRIBED)
def test_an_answer_without_a_description_is_recognised(answer):
    assert is_refusal(answer)


@pytest.mark.parametrize("answer", DESCRIPTIONS)
def test_an_ordinary_description_is_left_alone(answer):
    assert not is_refusal(answer)


@pytest.mark.parametrize("word", ["really", "directly", "and", "sorry", "i", "'", '"', "against my", "please share the"])
@pytest.mark.parametrize("times", [26, 5000])
def test_a_model_stuck_on_one_word_does_not_stop_the_program(word, times):
    """Repetition is a common way for a model to fail; twenty-six times "really" took half a minute."""
    started = time.perf_counter()

    is_refusal(f"I cannot {(word + ' ') * times}x")

    assert time.perf_counter() - started < 1
