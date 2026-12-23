"""Anthropic Claude VLM provider."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from vlm_providers.base import make_async_client, request_problem
from vlm_providers.chat_service import ChatService, connection_report

PUBLIC_ADDRESS = "https://api.anthropic.com"


class AnthropicProvider(ChatService):
    """Provider for Anthropic Messages API (Claude Vision)."""

    name = "anthropic"
    # Ids are complete as they are: with a date added the service answers 404.
    default_model = "claude-sonnet-5-6"
    spoken = {"temperature": ("temperature",), "output_config": ("effort", "outputconfig")}

    @property
    def _address(self) -> str:
        return self.config.endpoint.rstrip("/") or PUBLIC_ADDRESS

    @property
    def _headers(self) -> Dict[str, str]:
        return {"x-api-key": self.config.api_key, "anthropic-version": "2023-06-01"}

    async def _ask_about_picture(self, image_b64: str, question: str) -> Dict[str, Any]:
        picture = {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": image_b64}}
        return await self._request(
            [{"role": "user", "content": [picture, {"type": "text", "text": question}]}],
            max_tokens=self.config.caption_max_tokens,
            temperature=self.config.caption_temperature,
        )

    async def _ask_in_text(
        self, prompt: str, *, system_prompt: str, max_tokens: int, temperature: float
    ) -> Dict[str, Any]:
        return await self._request(
            [{"role": "user", "content": [{"type": "text", "text": prompt}]}],
            system_prompt=system_prompt,
            max_tokens=max_tokens,
            temperature=temperature,
        )

    async def _request(
        self,
        messages: List[Dict],
        *,
        system_prompt: Optional[str] = None,
        max_tokens: int = 1024,
        temperature: float = 0.3,
    ) -> Dict[str, Any]:
        body: Dict[str, Any] = {"model": self.model, "max_tokens": max_tokens, "messages": messages}
        system = self.config.system_prompt if system_prompt is None else system_prompt
        if system:
            body["system"] = system
        data = await self._post(
            lambda: make_async_client(self.config),
            self._address + "/v1/messages",
            self._headers,
            # Newer models always think, and thinking counts towards max_tokens: ask for little of it.
            {"temperature": temperature, "output_config": {"effort": "low"}},
            lambda settings: {**body, **settings},
        )
        usage = data.get("usage") or {}
        stopped = data.get("stop_reason")
        return {
            "caption": "".join(b.get("text") or "" for b in data.get("content") or [] if b.get("type") == "text"),
            "tokens": (usage.get("input_tokens") or 0) + (usage.get("output_tokens") or 0),
            "truncated": stopped == "max_tokens",
            "refused": stopped if stopped == "refusal" else "",
        }

    async def test_connection(self) -> Dict[str, Any]:
        """Asking the service keeps its list of models honest: every hardcoded one went stale within months."""
        try:
            async with make_async_client(self.config, timeout=10.0) as client:
                resp = await client.get(self._address + "/v1/models", headers=self._headers)
            return connection_report(resp, _model_names)
        except Exception as e:
            return {"status": "error", "error": request_problem(e), "error_type": "connection"}

    async def list_models(self) -> List[str]:
        return (await self.test_connection()).get("models", [])


def _model_names(data: Dict[str, Any]) -> List[str]:
    names = [entry.get("id") for entry in data.get("data") or [] if isinstance(entry, dict)]
    return [name.strip() for name in names if isinstance(name, str) and name.strip()]
