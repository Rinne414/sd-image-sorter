"""AI descriptions with the models that exist now (checked on the vendors' pages, 2026-12-23).

The fake services answer the way the vendors document it: newer models turn
settings down (temperature, max_tokens, a thinking level), refuse a picture
with an ordinary 200 answer, or use up their tokens thinking. No request leaves
this computer.
"""

from __future__ import annotations

import asyncio
import json
import re
import socket
import sys
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Callable

import httpx
import pytest
from PIL import Image

import vlm_providers.anthropic as anthropic_module
import vlm_providers.gemini as gemini_module
import vlm_providers.openai_compat as openai_module
from vlm_providers import turned_down
from vlm_providers.anthropic import AnthropicProvider
from vlm_providers.base import VLMConfig
from vlm_providers.gemini import GeminiProvider
from vlm_providers.local_models import RECOMMENDED_MODELS
from vlm_providers.openai_compat import OpenAICompatProvider
from vlm_providers.registry import list_providers

Answer = tuple[int, dict[str, Any]]


class Service:
    """A vendor on this computer: remembers what it was asked and answers by rule."""

    def __init__(self, rule: Callable[[dict[str, Any]], Answer]):
        self.rule = rule
        self.asked: list[dict[str, Any]] = []
        self.addresses: list[str] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        self.asked.append(body)
        self.addresses.append(str(request.url))
        status, answer = self.rule(body)
        return httpx.Response(status, json=answer)


@pytest.fixture
def connect(monkeypatch):
    turned_down.forget_all()

    def _connect(module, rule) -> Service:
        service = Service(rule)
        monkeypatch.setattr(
            module,
            "make_async_client",
            lambda _config, timeout=None: httpx.AsyncClient(transport=httpx.MockTransport(service)),
        )
        return service

    yield _connect
    turned_down.forget_all()


@pytest.fixture
def picture(tmp_path) -> str:
    path = tmp_path / "picture.png"
    Image.new("RGB", (16, 16), color="white").save(path)
    return str(path)


def _config(**changes) -> VLMConfig:
    return VLMConfig(**{"api_key": "k", "retry_delay_seconds": 0.0, "user_prompt": "Describe it.", **changes})


def _claude(text: str = "", stop: str = "end_turn", thinking: str = "") -> Answer:
    blocks = [{"type": "thinking", "thinking": thinking}] if thinking else []
    blocks += [{"type": "text", "text": text}] if text else []
    return 200, {"content": blocks, "stop_reason": stop, "usage": {"input_tokens": 10, "output_tokens": 5}}


def _gemini(text: str = "", finish: str = "STOP") -> Answer:
    parts = [{"text": "let me look", "thought": True}] + ([{"text": text}] if text else [])
    return 200, {
        "candidates": [{"content": {"parts": parts}, "finishReason": finish}],
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "thoughtsTokenCount": 7},
    }


def _turned_away(message: str) -> Answer:
    return 400, {"error": {"type": "invalid_request_error", "message": message}}


# The model asked when the field is empty --------------------------------------


def test_claude_with_an_empty_model_field_asks_a_model_that_exists(connect, picture):
    service = connect(anthropic_module, lambda _body: _claude("A girl."))

    result = asyncio.run(AnthropicProvider(_config()).caption_image(picture))

    assert service.asked[0]["model"] == "claude-sonnet-5-6"
    assert not re.search(r"-\d{8}$", service.asked[0]["model"])  # a date on an id is an unknown model
    assert result.model == "claude-sonnet-5-6"


def test_gemini_with_an_empty_model_field_asks_a_model_that_exists(connect, picture):
    service = connect(gemini_module, lambda _body: _gemini("A girl."))

    result = asyncio.run(GeminiProvider(_config()).caption_image(picture))

    assert "/models/gemini-3.5-flash-lite:generateContent" in service.addresses[0]
    assert result.caption == "A girl."
    assert result.tokens_used == 22  # thinking is billed, so it is counted
    assert result.model == "gemini-3.5-flash-lite"


def test_the_page_can_say_which_model_an_empty_field_means():
    defaults = {entry["id"]: entry["default_model"] for entry in list_providers()}

    assert defaults == {
        "openai_compat": "",
        "anthropic": "claude-sonnet-5-6",
        "gemini": "gemini-3.5-flash-lite",
    }


# Settings a model does not take -----------------------------------------------


def test_claude_models_without_temperature_still_describe_and_it_is_learned_once(connect, picture):
    service = connect(
        anthropic_module,
        lambda body: _turned_away("`temperature` is deprecated for this model.") if "temperature" in body else _claude("A girl."),
    )
    provider = AnthropicProvider(_config())

    first = asyncio.run(provider.caption_image(picture))
    second = asyncio.run(provider.caption_image(picture))

    assert (first.caption, first.retries_used, second.caption) == ("A girl.", 0, "A girl.")
    assert ["temperature" in body for body in service.asked] == [True, False, False]
    assert all(body["output_config"] == {"effort": "low"} for body in service.asked)


def test_older_claude_models_without_effort_keep_their_temperature(connect, picture):
    service = connect(
        anthropic_module,
        lambda body: _turned_away("This model does not support the effort parameter.") if "output_config" in body else _claude("A girl."),
    )

    result = asyncio.run(AnthropicProvider(_config(model="claude-haiku-4-5")).caption_image(picture))

    assert result.caption == "A girl."
    assert service.asked[-1]["temperature"] == 0.3
    assert "output_config" not in service.asked[-1]


def test_gemini_models_without_a_thinking_level_still_describe(connect, picture):
    service = connect(
        gemini_module,
        lambda body: _turned_away("Thinking level is not supported for this model.")
        if "thinkingConfig" in body["generationConfig"]
        else _gemini("A girl."),
    )

    result = asyncio.run(GeminiProvider(_config(model="gemini-older")).caption_image(picture))

    assert result.caption == "A girl."
    assert service.asked[0]["generationConfig"]["thinkingConfig"] == {"thinkingLevel": "LOW"}
    assert service.asked[1]["generationConfig"] == {"maxOutputTokens": 1024, "temperature": 0.3}


def test_openai_reasoning_models_get_the_new_name_of_the_token_limit(connect, picture):
    def rule(body):
        if "max_tokens" in body:
            return _turned_away("Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead.")
        if "temperature" in body:
            return _turned_away("Unsupported value: 'temperature' does not support 0.3 with this model. Only the default (1) value is supported.")
        return 200, {"choices": [{"message": {"content": "A girl."}, "finish_reason": "stop"}], "usage": {"total_tokens": 9}}

    service = connect(openai_module, rule)

    result = asyncio.run(OpenAICompatProvider(_config(endpoint="https://example.test/v1", model="new")).caption_image(picture))

    assert result.caption == "A girl."
    assert service.asked[-1]["max_completion_tokens"] == 1024
    assert not {"max_tokens", "temperature"} & set(service.asked[-1])


def test_another_mistake_in_the_request_is_reported_not_hidden(connect, picture):
    service = connect(openai_module, lambda _body: _turned_away("max_tokens is too large: 1024. This model supports at most 512."))

    result = asyncio.run(OpenAICompatProvider(_config(endpoint="https://example.test/v1", model="m")).caption_image(picture))

    assert len(service.asked) == 1
    assert "at most 512" in result.error


# Refused, cut off, used up ----------------------------------------------------

REFUSALS = {
    "claude, by its stop reason": (anthropic_module, AnthropicProvider, lambda: _claude("", stop="refusal")),
    "claude, in words": (anthropic_module, AnthropicProvider, lambda: _claude("I can't describe this image.")),
    "gemini, by its finish reason": (gemini_module, GeminiProvider, lambda: _gemini("", finish="SAFETY")),
    "gemini, before answering": (gemini_module, GeminiProvider, lambda: (200, {"promptFeedback": {"blockReason": "PROHIBITED_CONTENT"}})),
    "gemini, in words": (gemini_module, GeminiProvider, lambda: _gemini("I cannot describe this content.")),
}


@pytest.mark.parametrize("case", REFUSALS)
def test_a_refusal_is_an_error_and_never_the_description(connect, picture, case):
    module, provider, answer = REFUSALS[case]
    service = connect(module, lambda _body: answer())

    result = asyncio.run(provider(_config()).caption_image(picture))

    assert result.error_type == "nsfw_refused"
    assert result.error
    assert len(service.asked) == 1  # asking the same again is paid for and gives the same answer


@pytest.mark.parametrize("module,provider,refusal,answer", [
    (anthropic_module, AnthropicProvider, lambda: _claude("", stop="refusal"), lambda: _claude("A girl.")),
    (gemini_module, GeminiProvider, lambda: _gemini("", finish="SAFETY"), lambda: _gemini("A girl.")),
])
def test_the_second_prompt_is_used_after_a_refusal(connect, picture, module, provider, refusal, answer):
    service = connect(module, lambda body: answer() if "Clinical words only." in json.dumps(body) else refusal())

    result = asyncio.run(provider(_config(nsfw_retry_prompt="Clinical words only.")).caption_image(picture))

    assert (result.caption, result.error, len(service.asked)) == ("A girl.", None, 2)


@pytest.mark.parametrize("module,provider,answer", [
    (anthropic_module, AnthropicProvider, lambda: _claude("", stop="max_tokens", thinking="hmm")),
    (gemini_module, GeminiProvider, lambda: _gemini("", finish="MAX_TOKENS")),
])
def test_tokens_used_up_by_thinking_stop_at_once_and_say_what_to_change(connect, picture, module, provider, answer):
    service = connect(module, lambda _body: answer())

    result = asyncio.run(provider(_config(caption_max_tokens=700)).caption_image(picture))

    assert len(service.asked) == 1
    assert result.error_type == "truncated_empty_response"
    assert "700-token" in result.error and "Caption max tokens" in result.error
    assert result.tokens_used > 0


@pytest.mark.parametrize("module,provider,answer", [
    (anthropic_module, AnthropicProvider, lambda: _claude("A girl with", stop="max_tokens")),
    (gemini_module, GeminiProvider, lambda: _gemini("A girl with", finish="MAX_TOKENS")),
])
def test_half_a_sentence_never_becomes_a_description(connect, picture, module, provider, answer):
    connect(module, lambda _body: answer())

    result = asyncio.run(provider(_config(caption_max_tokens=70)).caption_image(picture))

    assert (result.caption, result.error_type) == ("", "truncated_empty_response")
    assert "70-token" in result.error and "Caption max tokens" in result.error


@pytest.mark.parametrize("module,provider,answer", [
    (anthropic_module, AnthropicProvider, lambda: _claude("A girl. She holds a red", stop="max_tokens")),
    (gemini_module, GeminiProvider, lambda: _gemini("A girl. She holds a red", finish="MAX_TOKENS")),
])
def test_a_description_that_was_cut_off_keeps_its_whole_sentences_and_says_so(connect, picture, module, provider, answer):
    connect(module, lambda _body: answer())

    result = asyncio.run(provider(_config()).caption_image(picture))

    assert (result.caption, result.truncated, result.error) == ("A girl.", True, None)


def test_tokens_of_every_attempt_are_counted(connect, picture):
    answers = [_claude(""), _claude("A girl.")]
    connect(anthropic_module, lambda _body: answers.pop(0))

    result = asyncio.run(AnthropicProvider(_config()).caption_image(picture))

    assert (result.caption, result.retries_used, result.tokens_used) == ("A girl.", 1, 30)


# Google's addresses for a company project (Vertex) ----------------------------


@pytest.mark.parametrize("location,host", [
    ("", "aiplatform.googleapis.com"),
    ("global", "aiplatform.googleapis.com"),
    ("us", "aiplatform.us.rep.googleapis.com"),
    ("eu", "aiplatform.eu.rep.googleapis.com"),
    ("us-central1", "us-central1-aiplatform.googleapis.com"),
])
def test_vertex_addresses(connect, picture, monkeypatch, location, host):
    async def token(_config):
        return "t"

    monkeypatch.setattr(gemini_module, "_get_vertex_access_token", token)
    service = connect(gemini_module, lambda _body: _gemini("A girl."))

    asyncio.run(GeminiProvider(_config(use_vertex=True, vertex_project="p", vertex_location=location)).caption_image(picture))

    assert service.addresses[0] == (
        f"https://{host}/v1/projects/p/locations/{location or 'global'}"
        "/publishers/google/models/gemini-3.5-flash-lite:generateContent"
    )


def test_a_model_missing_from_a_region_is_explained(connect, picture, monkeypatch):
    async def token(_config):
        return "t"

    monkeypatch.setattr(gemini_module, "_get_vertex_access_token", token)
    connect(gemini_module, lambda _body: (404, {"error": {"message": "Publisher Model was not found"}}))

    result = asyncio.run(
        GeminiProvider(_config(use_vertex=True, vertex_project="p", vertex_location="us-central1")).caption_image(picture)
    )

    assert "us-central1" in result.error and "global" in result.error


# The menu for this computer ----------------------------------------------------


def test_the_menu_has_no_name_that_ollama_does_not_know():
    ids = {model["id"] for model in RECOMMENDED_MODELS}

    assert "qwen2.5vl:7b" in ids
    assert not {"qwen2.5-vl:7b", "prutser/gemma-4-26B-A4B-it-ara-abliterated"} & ids


def test_the_menu_never_promises_a_model_on_less_memory_than_its_file():
    too_small = [m["id"] for m in RECOMMENDED_MODELS if m["vram_min_gb"] <= m["size_gb"]]

    assert too_small == []


# What the page says and what leaves the computer -------------------------------


def test_the_page_names_the_model_that_is_asked():
    page = (Path(__file__).parents[2] / "frontend" / "index.html").read_text(encoding="utf-8")

    for entry in list_providers():
        said = re.search(rf'<option value="{entry["id"]}"(?: data-default-model="([^"]*)")?', page)
        assert (said.group(1) or "") == entry["default_model"]
    example = re.search(r'data-example-model="([^"]+)"', page).group(1)
    assert example in {model["id"] for model in RECOMMENDED_MODELS}


def test_the_gemini_key_travels_in_a_header_not_in_the_address(monkeypatch, picture):
    asked: list[httpx.Request] = []

    def service(request: httpx.Request) -> httpx.Response:
        asked.append(request)
        return httpx.Response(200, json=_gemini("A girl.")[1] if request.method == "POST" else {"models": []})

    monkeypatch.setattr(
        gemini_module, "make_async_client", lambda *_a, **_k: httpx.AsyncClient(transport=httpx.MockTransport(service))
    )
    provider = GeminiProvider(_config(api_key="AIza-made-up"))

    asyncio.run(provider.caption_image(picture))
    asyncio.run(provider.test_connection())

    assert [request.method for request in asked] == ["POST", "GET"]
    assert all(request.headers["x-goog-api-key"] == "AIza-made-up" for request in asked)
    assert all("AIza-made-up" not in str(request.url) for request in asked)


@pytest.mark.parametrize("with_tags", [True, False])
def test_a_refusal_never_becomes_a_training_caption(connect, picture, monkeypatch, with_tags):
    """Through the path a Smart Tag run takes: up to 3.11 the refusal was stored as the caption."""
    from services.smart_tag import caption_phase
    from services.smart_tag.jobs import SmartTagJobState
    from services.smart_tag.request import SmartTagRequest
    from services.smart_tag.results import _booru_partial_from_tag_result

    connect(anthropic_module, lambda _body: _claude("I can't describe this image."))
    stored: list[dict[str, Any]] = []
    monkeypatch.setattr(caption_phase, "_persist_result", lambda _id, result, *_a, **_k: stored.append(result))
    request = SmartTagRequest(image_ids=[1], enable_wd14=with_tags, enable_vlm=True, natural_language_mode="vlm")
    context = caption_phase._build_caption_phase(request, AnthropicProvider(_config()), None)

    caption_phase._run_caption_phase(
        SmartTagJobState(job_id="job", total=1),
        request,
        [("1", 1, picture, _booru_partial_from_tag_result({}, request))],
        context,
    )

    assert "describe" not in json.dumps(stored, default=str)
    assert len(stored) == int(with_tags)


# Found on review ---------------------------------------------------------------

SERVICES = [
    (anthropic_module, AnthropicProvider, _claude),
    (gemini_module, GeminiProvider, _gemini),
    (openai_module, OpenAICompatProvider, lambda text: (200, {"choices": [{"message": {"content": text}}]})),
]


@pytest.mark.parametrize("module,provider,answer", SERVICES)
@pytest.mark.parametrize("words", ['A girl shouts "I can\'t stop!" in a speech bubble.', "The sign reads “I will not wait”."])
def test_words_written_in_the_picture_are_not_a_refusal(connect, picture, module, provider, answer, words):
    connect(module, lambda _body: answer(words))

    result = asyncio.run(provider(_config(endpoint="https://example.test/v1", model="m")).caption_image(picture))

    assert (result.caption, result.error) == (words, None)


@pytest.mark.parametrize("output_format", ["both", "danbooru_tags", "nl_caption"])
def test_a_refusal_is_found_in_every_output_format(connect, picture, output_format):
    said = "I cannot describe this image."
    text = json.dumps({"description": said, "tags": ""}) if output_format == "both" else said
    connect(anthropic_module, lambda _body: _claude(text))

    result = asyncio.run(AnthropicProvider(_config(output_format=output_format)).caption_image(picture))

    assert result.error_type == "nsfw_refused"


def test_two_requests_at_once_do_not_forget_what_the_other_learned():
    temperature, effort = ("temperature", "0.3"), ("output_config", "")
    turned_down.remember(("address", "model"), frozenset({temperature, effort}))
    turned_down.remember(("address", "model"), frozenset({temperature}))

    assert turned_down.known(("address", "model")) == {temperature, effort}
    turned_down.forget_all()


def test_a_temperature_that_was_too_high_can_be_put_right(connect, picture):
    def service(body):
        return _turned_away("temperature: range: 0..1") if body.get("temperature", 0) > 1 else _claude("A girl.")

    asked = connect(anthropic_module, service).asked

    for temperature in (1.5, 1.5, 0.7):
        asyncio.run(AnthropicProvider(_config(caption_temperature=temperature)).caption_image(picture))

    assert [body.get("temperature") for body in asked] == [1.5, None, None, 0.7]


def test_the_second_prompt_is_tried_once(connect, picture):
    service = connect(anthropic_module, lambda _body: _claude("", stop="refusal"))

    result = asyncio.run(
        AnthropicProvider(_config(nsfw_retry_prompt="Clinical words only.", max_retries=3)).caption_image(picture)
    )

    assert (len(service.asked), result.error_type) == (2, "nsfw_refused")


def test_the_error_quotes_what_the_model_said_instead(connect, picture):
    connect(anthropic_module, lambda _body: _claude("I don't see an image attached."))

    result = asyncio.run(AnthropicProvider(_config()).caption_image(picture))

    assert (result.caption, "I don't see an image attached." in result.error) == ("", True)


ALL_SERVICES = [AnthropicProvider, GeminiProvider, OpenAICompatProvider]


@pytest.mark.parametrize("provider", ALL_SERVICES)
@pytest.mark.parametrize("key", ["sk-secret\nsecond line", "ｓｋ-secret"])
def test_a_key_that_cannot_be_sent_is_not_shown(picture, provider, key):
    # A real socket: the library that writes the headers quotes the bad one in full.
    with socket.create_server(("127.0.0.1", 0)) as listening:
        address = f"http://127.0.0.1:{listening.getsockname()[1]}"
        asked = provider(_config(api_key=key, endpoint=address, model="m", max_retries=0, timeout_seconds=5))
        described = asyncio.run(asked.caption_image(picture))
        tested = asyncio.run(asked.test_connection())

    for said in (described.error, tested["error"]):
        assert "secret" not in said
        assert "Copy the key" in said


def test_a_space_copied_along_with_the_key_does_no_harm():
    config = _config(api_key=" sk-made-up\n", endpoint=" https://example.test/v1 ")

    assert (config.api_key, config.endpoint) == ("sk-made-up", "https://example.test/v1")


@pytest.mark.parametrize("module,provider", [
    (anthropic_module, AnthropicProvider), (gemini_module, GeminiProvider), (openai_module, OpenAICompatProvider),
])
@pytest.mark.parametrize("status,found", [
    (401, {"status": "error", "error_type": "auth"}),
    (429, {"status": "error", "error_type": "rate_limit"}),
    (503, {"status": "error", "error_type": "server_error"}),
    (404, {"status": "ok", "key_checked": False}),
])
def test_a_connection_test_does_not_say_connected_when_it_was_turned_away(monkeypatch, module, provider, status, found):
    monkeypatch.setattr(
        module,
        "make_async_client",
        lambda *_a, **_k: httpx.AsyncClient(transport=httpx.MockTransport(lambda _r: httpx.Response(status, json={}))),
    )

    result = asyncio.run(provider(_config(endpoint="https://example.test/v1")).test_connection())

    assert {name: result.get(name) for name in found} == found


def test_a_google_login_is_renewed_when_it_really_runs_out(monkeypatch):
    # google-auth gives the time in UTC without saying so.
    runs_out = datetime(2030, 1, 1, 12, 0, 0)
    login = SimpleNamespace(token="t", expiry=runs_out, refresh=lambda _request: None)
    account = SimpleNamespace(Credentials=SimpleNamespace(from_service_account_info=lambda *_a, **_k: login))
    monkeypatch.setitem(sys.modules, "google", SimpleNamespace())
    monkeypatch.setitem(sys.modules, "google.oauth2", SimpleNamespace(service_account=account))
    for name in ("google.auth", "google.auth.transport"):
        monkeypatch.setitem(sys.modules, name, SimpleNamespace())
    monkeypatch.setitem(sys.modules, "google.auth.transport.requests", SimpleNamespace(Request=object))
    monkeypatch.setattr(gemini_module, "_VERTEX_TOKEN_CACHE", {})

    asyncio.run(gemini_module._get_vertex_access_token(_config(service_account_json='{"type": "service_account"}')))

    [(_token, kept_until)] = gemini_module._VERTEX_TOKEN_CACHE.values()
    assert kept_until == runs_out.replace(tzinfo=timezone.utc).timestamp()
