"""OpenAI-compatible VLM provider.

Covers: OpenAI, Ollama, vLLM, LMStudio, OpenRouter, Volcengine Ark, any /v1/chat/completions endpoint.
"""
from __future__ import annotations

import logging
from typing import Any, Dict, List

import httpx

from vlm_providers.base import (
    ProviderError,
    assert_safe_request_url,
    make_async_client,
    request_problem,
    strip_reasoning,
)
from vlm_providers.chat_service import ChatService, connection_report

logger = logging.getLogger(__name__)


class OpenAICompatProvider(ChatService):
    """Provider for any OpenAI-compatible /v1/chat/completions endpoint."""

    name = "openai_compat"
    ran_out_advice = (
        "Select a non-thinking/Instruct caption model (for Ollama Qwen3-VL use qwen3-vl:8b-instruct), "
        "or increase Caption max tokens in VLM Settings."
    )
    # OpenAI's reasoning models take the limit only under its new name, and say so.
    spoken = {"max_tokens": ("maxcompletiontokens",), "temperature": ("temperature",)}
    renamed = frozenset({"max_tokens"})

    async def _ask_about_picture(self, image_b64: str, question: str) -> Dict[str, Any]:
        picture = {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{image_b64}"}}
        return await self._request(
            self._messages(self.config.system_prompt, [picture, {"type": "text", "text": question}]),
            max_tokens=self.config.caption_max_tokens,
            temperature=self.config.caption_temperature,
        )

    async def _ask_in_text(
        self, prompt: str, *, system_prompt: str, max_tokens: int, temperature: float
    ) -> Dict[str, Any]:
        return await self._request(
            self._messages(system_prompt, prompt), max_tokens=max_tokens, temperature=temperature
        )

    @staticmethod
    def _messages(system_prompt: str, content: Any) -> List[Dict[str, Any]]:
        system = [{"role": "system", "content": system_prompt}] if system_prompt else []
        return [*system, {"role": "user", "content": content}]

    async def _request(
        self, messages: List[Dict], *, max_tokens: int = 1024, temperature: float = 0.3
    ) -> Dict[str, Any]:
        url = self.config.endpoint.rstrip("/") + "/chat/completions"
        assert_safe_request_url(url)
        headers = {"Authorization": f"Bearer {self.config.api_key}"} if self.config.api_key else {}

        def body(settings: Dict[str, Any]) -> Dict[str, Any]:
            limit = {} if "max_tokens" in settings else {"max_completion_tokens": max_tokens}
            return {"model": self.config.model, "messages": messages, **settings, **limit}

        data = await self._post(
            lambda: make_async_client(self.config),
            url,
            headers,
            {"max_tokens": max_tokens, "temperature": temperature},
            body,
        )

        first = (data.get("choices") or [{}])[0] or {}
        # Only the assistant's answer content is used. A sibling
        # ``reasoning_content`` field (DeepSeek/QwQ-style vendors expose
        # chain-of-thought there) is deliberately ignored, and inline
        # <think>..</think> inside the content is cut out, so reasoning never
        # leaks into captions or tags.
        message = first.get("message") or {}
        finish_reason = str(first.get("finish_reason") or "").lower()
        # finish_reason == "length" means the model hit the token cap mid-output
        # (a partial caption or a cut-off tag list). Flag it so callers can warn;
        # we deliberately do NOT auto-retry, that would just burn tokens.
        truncated = finish_reason == "length"
        if truncated:
            logger.warning(
                "VLM output truncated (finish_reason=length): raise max tokens for complete captions/tags."
            )
        usage = data.get("usage") or {}
        return {
            "caption": strip_reasoning(message.get("content") or ""),
            "tokens": usage.get("total_tokens") or usage.get("completion_tokens") or 0,
            "truncated": truncated,
            "refused": finish_reason if finish_reason == "content_filter" else "",
            "said": message.get("refusal") or "",
        }

    async def test_connection(self) -> Dict[str, Any]:
        url = self.config.endpoint.rstrip("/") + "/models"
        try:
            assert_safe_request_url(url)
        except ProviderError as e:
            return {"status": "error", "error": str(e), "error_type": e.error_type}
        headers = {}
        if self.config.api_key:
            headers["Authorization"] = f"Bearer {self.config.api_key}"

        try:
            async with make_async_client(self.config, timeout=10.0) as client:
                resp = await client.get(url, headers=headers)
            return connection_report(
                resp, lambda data: [m.get("id", "") for m in data.get("data") or [] if isinstance(m, dict)]
            )
        except httpx.TimeoutException:
            return {"status": "error", "error": "Connection timed out", "error_type": "timeout"}
        except httpx.ConnectError as e:
            return {"status": "error", "error": f"Cannot connect: {e}", "error_type": "connection"}
        except Exception as e:
            return {"status": "error", "error": request_problem(e), "error_type": "unknown"}

    async def list_models(self) -> List[str]:
        result = await self.test_connection()
        return result.get("models", [])
