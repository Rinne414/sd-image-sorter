"""The prompt and the negative prompt are never the same text read twice.

ComfyUI's newer encoders make both conditionings in one node, and some savers
repeat the prompt after "Negative prompt:". 280 of about 27,000 pictures in a
real library showed their prompt a second time as the negative prompt, and 7
showed the list of faults as the prompt. The workflow shapes live in
``fixtures/comfyui_workflows``; here are the saved texts and the edges.
"""

from __future__ import annotations

import json

import pytest
from PIL import Image
from PIL.PngImagePlugin import PngInfo

from metadata_parser import MetadataParser, parse_image

FAULTS = "worst quality, low quality, bad anatomy, watermark, blurry"


def _png(tmp_path, **chunks):
    info = PngInfo()
    for name, text in chunks.items():
        info.add_text(name, text)
    path = tmp_path / "picture.png"
    Image.new("RGB", (8, 8)).save(path, pnginfo=info)
    return str(path)


def _parameters(prompt, negative):
    return f"{prompt}\nNegative prompt: {negative}\nSteps: 12, Sampler: euler simple, CFG scale: 1.0, Seed: 7, Size: 1024x1024, Model: demo"


def _graph(encoder, positive, negative, **more):
    return {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": "demo.safetensors"}},
        "5": encoder,
        "9": {"class_type": "EmptyLatentImage", "inputs": {"width": 64, "height": 64, "batch_size": 1}},
        "10": {"class_type": "KSampler", "inputs": {
            "seed": 1, "steps": 8, "cfg": 1.0, "sampler_name": "euler", "scheduler": "simple", "denoise": 1.0,
            "model": ["1", 0], "positive": positive, "negative": negative, "latent_image": ["9", 0],
        }},
        **more,
    }


def test_a_saver_that_repeats_the_prompt_as_negative_leaves_one_prompt(tmp_path):
    path = _png(tmp_path, parameters=_parameters("a woman in a yellow raincoat, harbour", "a woman in a yellow raincoat, harbour"))
    parsed = parse_image(path)
    assert parsed["prompt"] == "a woman in a yellow raincoat, harbour"
    assert not parsed["negative_prompt"]


def test_line_breaks_alone_do_not_make_two_texts(tmp_path):
    path = _png(tmp_path, parameters=_parameters("a yellow raincoat,\nharbour at dawn", "a yellow raincoat, harbour at dawn"))
    parsed = parse_image(path)
    assert parsed["prompt"] == "a yellow raincoat,\nharbour at dawn"
    assert not parsed["negative_prompt"]


def test_a_list_of_faults_found_on_both_sides_is_the_negative_prompt(tmp_path):
    parsed = parse_image(_png(tmp_path, parameters=_parameters(FAULTS, FAULTS)))
    assert not parsed["prompt"]
    assert parsed["negative_prompt"] == FAULTS


def test_different_texts_stay_as_they_are(tmp_path):
    parsed = parse_image(_png(tmp_path, parameters=_parameters("a yellow raincoat", "people, text")))
    assert (parsed["prompt"], parsed["negative_prompt"]) == ("a yellow raincoat", "people, text")


def test_the_word_unknown_written_by_a_saver_is_not_a_prompt(tmp_path):
    parsed = parse_image(_png(tmp_path, parameters=_parameters("unknown", "unknown")))
    assert not parsed["prompt"]
    assert not parsed["negative_prompt"]


def test_the_workflow_answers_when_the_saver_wrote_unknown(tmp_path):
    encoder = {"class_type": "CLIPTextEncode", "inputs": {"text": "a stone bridge over a green river, rain", "clip": ["1", 1]}}
    other = {"class_type": "CLIPTextEncode", "inputs": {"text": FAULTS, "clip": ["1", 1]}}
    graph = _graph(encoder, ["5", 0], ["6", 0], **{"6": other})
    parsed = parse_image(_png(tmp_path, parameters=_parameters("unknown", "unknown"), prompt=json.dumps(graph)))
    assert parsed["prompt"] == "a stone bridge over a green river, rain"
    assert parsed["negative_prompt"] == FAULTS


def test_one_conditioning_wired_to_both_sides_is_the_prompt():
    encoder = {"class_type": "CLIPTextEncode", "inputs": {"text": "a stone bridge over a green river", "clip": ["1", 1]}}
    prompt, negative, *_ = MetadataParser()._extract_comfyui_data_extended(_graph(encoder, ["5", 0], ["5", 0]))
    assert prompt == "a stone bridge over a green river"
    assert not negative


def test_a_setting_named_after_the_negative_side_is_not_its_text():
    encoder = {"class_type": "TwoSidedTextEncode", "inputs": {
        "prompt": "a stone bridge over a green river", "negative_prompt": "", "negative_layers": "9,18,27", "negative_text_tokens": 512,
    }}
    prompt, negative, *_ = MetadataParser()._extract_comfyui_data_extended(_graph(encoder, ["5", 0], ["5", 1]))
    assert prompt == "a stone bridge over a green river"
    assert not negative


def test_a_negative_wired_into_the_shared_encoder_is_followed():
    encoder = {"class_type": "TwoSidedTextEncode", "inputs": {"prompt": "a stone bridge over a green river", "negative_prompt": ["7", 0]}}
    text = {"class_type": "PrimitiveString", "inputs": {"value": "people, cars, text"}}
    prompt, negative, *_ = MetadataParser()._extract_comfyui_data_extended(_graph(encoder, ["5", 0], ["5", 1], **{"7": text}))
    assert prompt == "a stone bridge over a green river"
    assert negative == "people, cars, text"


def test_a_prompt_panel_used_for_the_negative_side_only_keeps_its_text():
    """WeiLin's panel writes into `positive` also when it feeds the negative side."""
    encoder = {"class_type": "CLIPTextEncode", "inputs": {"text": "a stone bridge over a green river", "clip": ["1", 1]}}
    panel = {"class_type": "WeiLinPromptUI", "inputs": {"positive": FAULTS, "opt_clip": ["1", 1]}}
    prompt, negative, *_ = MetadataParser()._extract_comfyui_data_extended(_graph(encoder, ["5", 0], ["6", 0], **{"6": panel}))
    assert prompt == "a stone bridge over a green river"
    assert negative == FAULTS


@pytest.mark.parametrize("wire", ["loader", "edit"])
def test_easy_use_loader_and_editor_give_each_side_its_text(wire):
    loader = {"class_type": "easy comfyLoader", "inputs": {"ckpt_name": "demo.safetensors", "positive": "two foxes on a bridge", "negative": FAULTS}}
    editor = {"class_type": "easy pipeEdit", "inputs": {"clip_skip": 0, "model": ["1", 0], "pipe": ["5", 0], "neg": ["7", 0]}}
    text = {"class_type": "CLIPTextEncode", "inputs": {"text": "people, cars, text, bad anatomy, lowres, watermark", "clip": ["1", 1]}}
    out = {"class_type": "easy pipeOut", "inputs": {"pipe": ["5", 0]}}
    source = "8" if wire == "loader" else "6"
    graph = _graph(loader, [source, 2], [source, 3], **{"6": editor, "7": text, "8": out})
    prompt, negative, *_ = MetadataParser()._extract_comfyui_data_extended(graph)
    assert prompt == "two foxes on a bridge"
    assert negative == (FAULTS if wire == "loader" else text["inputs"]["text"])


# --- Picture files that only carry the editor's own copy of the workflow ----


def _ui_node(node_id, class_type, inputs=(), box=None, title=""):
    """One node of the editor's format. inputs: (name, type, link id or None, is it a box too)."""
    return {
        "id": node_id, "type": class_type, "title": title, "widgets_values": box or [],
        "inputs": [
            {"name": name, "type": kind, "link": link, **({"widget": {"name": name}} if boxed else {})}
            for name, kind, link, boxed in inputs
        ],
    }


def _ui_workflow(nodes, links):
    """links: link id -> (from node, from output, to node, type)."""
    slots = {node["id"]: {item["link"]: n for n, item in enumerate(node["inputs"])} for node in nodes}
    return json.dumps({
        "nodes": nodes,
        "links": [[i, a, slot, b, slots[b][i], kind] for i, (a, slot, b, kind) in links.items()],
    })


PROMPT = "1girl, green raincoat, harbour, looking at viewer"
RULES = "^text$\n.*watermark.*\n.*logo.*\n^signature$, artist name, username"
CAPTION = "A girl in a green raincoat stands at the harbour in the evening light."


def _cleaned_and_captioned(shown_whole=None):
    """prompt box -> cleaner with rules -> joined with a caption -> pipe -> sampler (Easy-Use)."""
    nodes = [
        _ui_node(1, "CLIPTextEncode", [("text", "STRING", 11, True)], [""]),
        _ui_node(2, "CLIPTextEncode", [("text", "STRING", None, True)], [FAULTS]),
        _ui_node(3, "easy promptConcat", [("prompt1", "STRING", 12, False), ("prompt2", "STRING", 13, False)], [", "]),
        _ui_node(4, "PromptRegexCleaner", [("prompt", "STRING", 14, False)], [RULES]),
        _ui_node(5, "CR Prompt Text", [("prompt", "STRING", None, True)], [PROMPT], title="prompt"),
        _ui_node(6, "ShowText|pysssss", [("text", "STRING", 15, False)], [[CAPTION]]),
        _ui_node(7, "VisionModelGenerate", [("image", "IMAGE", 16, False), ("prompt", "STRING", 17, False)], []),
        _ui_node(8, "LoadImage", [], ["reference.png"]),
        _ui_node(9, "GroundingBuilder", [("text", "STRING", None, True)], ["somebody else, a second person, 2girls, night"]),
        _ui_node(20, "easy pipeIn", [("pos", "CONDITIONING", 18, False), ("neg", "CONDITIONING", 19, False)]),
        _ui_node(21, "easy preSampling", [("pipe", "PIPE_LINE", 21, False)], [20, 5, "euler", "normal", 1, 7]),
        _ui_node(22, "easy kSampler", [("pipe", "PIPE_LINE", 22, False)], ["Preview"]),
    ]
    links = {
        11: (3, 0, 1, "STRING"), 12: (4, 0, 3, "STRING"), 13: (6, 0, 3, "STRING"), 14: (5, 0, 4, "STRING"),
        15: (7, 0, 6, "STRING"), 16: (8, 0, 7, "IMAGE"), 17: (9, 0, 7, "STRING"), 18: (1, 0, 20, "CONDITIONING"),
        19: (2, 0, 20, "CONDITIONING"), 21: (20, 0, 21, "PIPE_LINE"), 22: (21, 0, 22, "PIPE_LINE"),
    }
    if shown_whole:
        nodes.append(_ui_node(30, "ShowText|pysssss", [("text", "STRING", 31, False)], [[shown_whole]]))
        links[31] = (3, 0, 30, "STRING")
    return _ui_workflow(nodes, links)


def test_the_rules_of_a_prompt_cleaner_are_not_the_prompt(tmp_path):
    parsed = parse_image(_png(tmp_path, workflow=_cleaned_and_captioned()))
    assert PROMPT in parsed["prompt"]
    assert "watermark" not in parsed["prompt"]
    assert parsed["negative_prompt"] == FAULTS


def test_what_a_describing_model_is_asked_is_not_the_prompt_but_its_answer_is(tmp_path):
    parsed = parse_image(_png(tmp_path, workflow=_cleaned_and_captioned()))
    assert CAPTION in parsed["prompt"]
    assert "second person" not in parsed["prompt"]


def test_the_whole_prompt_kept_by_a_display_node_wins_over_its_parts(tmp_path):
    whole = f"masterpiece, best quality, {PROMPT}, rain, wet ground, {CAPTION}"
    parsed = parse_image(_png(tmp_path, workflow=_cleaned_and_captioned(shown_whole=whole)))
    assert parsed["prompt"] == whole
    assert parsed["negative_prompt"] == FAULTS


@pytest.mark.parametrize("key", ["prompt", "text"])
def test_a_question_about_a_picture_is_not_the_prompt(key):
    graph = _graph(
        {"class_type": "CLIPTextEncode", "inputs": {"text": ["30", 0], "clip": ["1", 1]}}, ["5", 0], ["6", 0],
        **{
            "6": {"class_type": "CLIPTextEncode", "inputs": {"text": FAULTS, "clip": ["1", 1]}},
            "30": {"class_type": "VisionModelGenerate", "inputs": {
                "image": ["31", 0], key: "Describe this picture in one sentence, in detail."}},
            "31": {"class_type": "LoadImage", "inputs": {"image": "reference.png"}},
        },
    )
    positive, negative, *_ = MetadataParser()._extract_comfyui_data_extended(graph)
    assert "Describe" not in (positive or "")
    assert negative == FAULTS


def test_an_edit_encoder_keeps_its_text_although_it_takes_in_a_picture():
    encoder = {"class_type": "TextEncodeQwenImageEdit", "inputs": {
        "clip": ["1", 1], "vae": ["1", 2], "image": ["31", 0], "prompt": "make the raincoat blue"}}
    graph = _graph(encoder, ["5", 0], ["6", 0], **{
        "6": {"class_type": "CLIPTextEncode", "inputs": {"text": FAULTS, "clip": ["1", 1]}},
        "31": {"class_type": "LoadImage", "inputs": {"image": "reference.png"}},
    })
    positive, negative, *_ = MetadataParser()._extract_comfyui_data_extended(graph)
    assert positive == "make the raincoat blue"
    assert negative == FAULTS
