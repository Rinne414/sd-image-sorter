"""Google Gemini / Vertex AI VLM provider.

Supports two modes:
- Public Gemini API (https://generativelanguage.googleapis.com/) using API key.
- Vertex AI (one address per location, see _vertex_address) using service account JSON for OAuth2 token.

When use_vertex=True, requires google-auth library. Falls back gracefully with helpful error.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import time
from datetime import timezone
from typing import Any, Dict, List, Optional, Tuple

from vlm_providers.base import (
    DEFAULT_VERTEX_LOCATION,
    ProviderError,
    VLMConfig,
    make_async_client,
    request_problem,
)
from vlm_providers.chat_service import ChatService, connection_report

logger = logging.getLogger(__name__)


# Cache: (service_account_json_hash) -> (token, expiry_epoch)
_VERTEX_TOKEN_CACHE: Dict[str, Tuple[str, float]] = {}


def _hash_sa(sa_content: str) -> str:
    """Stable cache key for a service account credential string."""
    import hashlib
    return hashlib.sha256(sa_content.encode("utf-8", errors="ignore")).hexdigest()[:16]


def _resolve_service_account(sa_input: str) -> Optional[Dict[str, Any]]:
    """Resolve service_account_json field: may be raw JSON or a file path."""
    if not sa_input:
        return None
    sa_input = sa_input.strip()
    # If looks like JSON object, parse directly
    if sa_input.startswith("{"):
        try:
            return json.loads(sa_input)
        except json.JSONDecodeError:
            return None
    # Otherwise treat as file path
    try:
        if os.path.isfile(sa_input):
            with open(sa_input, "r", encoding="utf-8") as f:
                return json.load(f)
    except (OSError, json.JSONDecodeError):
        return None
    return None


async def _get_vertex_access_token(config: VLMConfig) -> str:
    """Mint a Vertex AI access token using the service account.

    Caches tokens for ~50 minutes (default JWT lifetime is 1 hour).
    Raises ProviderError on auth failure.
    """
    sa_data = _resolve_service_account(config.service_account_json)
    if not sa_data:
        raise ProviderError(
            "Vertex AI requires service_account_json (JSON content or file path)",
            error_type="auth",
            retryable=False,
        )

    cache_key = _hash_sa(config.service_account_json)
    cached = _VERTEX_TOKEN_CACHE.get(cache_key)
    if cached and cached[1] > time.time() + 60:
        return cached[0]

    try:
        # Lazy import — only required for Vertex
        from google.oauth2 import service_account  # type: ignore[import-untyped]
        from google.auth.transport.requests import Request  # type: ignore[import-untyped]
    except ImportError:
        raise ProviderError(
            "Vertex AI requires 'google-auth' package. Install with: pip install google-auth",
            error_type="missing_dependency",
            retryable=False,
        )

    try:
        credentials = service_account.Credentials.from_service_account_info(
            sa_data,
            scopes=["https://www.googleapis.com/auth/cloud-platform"],
        )
        # Refresh in a thread to avoid blocking the event loop
        loop = asyncio.get_event_loop()
        await loop.run_in_executor(None, credentials.refresh, Request())
        token = credentials.token
        # google-auth gives the time in UTC without saying so.
        runs_out = credentials.expiry
        expiry = runs_out.replace(tzinfo=timezone.utc).timestamp() if runs_out else (time.time() + 3000)
        _VERTEX_TOKEN_CACHE[cache_key] = (token, expiry)
        return token
    except Exception as e:
        raise ProviderError(f"Vertex auth failed: {e}", error_type="auth", retryable=False)


PUBLIC_ADDRESS = "https://generativelanguage.googleapis.com"
_REFUSED = {"SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "IMAGE_PROHIBITED_CONTENT", "RECITATION", "SPII"}


def _vertex_address(location: str) -> str:
    """Google's address for a location: the shared one, the US and EU ones, or a single region."""
    if location == "global":
        return "https://aiplatform.googleapis.com"
    if location in ("us", "eu"):
        return f"https://aiplatform.{location}.rep.googleapis.com"
    return f"https://{location}-aiplatform.googleapis.com"


class GeminiProvider(ChatService):
    """Provider for Google Gemini / Vertex AI."""

    name = "gemini"
    default_model = "gemini-3.5-flash-lite"
    spoken = {"temperature": ("temperature",), "thinkingConfig": ("thinking",)}

    @property
    def _location(self) -> str:
        return self.config.vertex_location or DEFAULT_VERTEX_LOCATION

    @property
    def _address(self) -> str:
        own = self.config.endpoint.rstrip("/")
        return own or (_vertex_address(self._location) if self.config.use_vertex else PUBLIC_ADDRESS)

    @property
    def _key(self) -> Dict[str, str]:
        # A header, not ?key= in the address: addresses are written to the log.
        return {"x-goog-api-key": self.config.api_key}

    @property
    def _thinking(self) -> Optional[Dict[str, str]]:
        """Thinking counts towards the token limit; a description needs little of it.

        The default model thinks least when nothing is said, so nothing is said to it.
        """
        return None if self.model == self.default_model else {"thinkingLevel": "LOW"}

    async def _ask_about_picture(self, image_b64: str, question: str) -> Dict[str, Any]:
        return await self._request(
            [{"inline_data": {"mime_type": "image/jpeg", "data": image_b64}}, {"text": question}],
            max_tokens=self.config.caption_max_tokens,
            temperature=self.config.caption_temperature,
        )

    async def _ask_in_text(
        self, prompt: str, *, system_prompt: str, max_tokens: int, temperature: float
    ) -> Dict[str, Any]:
        return await self._request(
            [{"text": prompt}], system_prompt=system_prompt, max_tokens=max_tokens, temperature=temperature
        )

    async def _request(
        self,
        parts: List[Dict[str, Any]],
        *,
        system_prompt: Optional[str] = None,
        max_tokens: int = 1024,
        temperature: float = 0.3,
    ) -> Dict[str, Any]:
        body: Dict[str, Any] = {"contents": [{"role": "user", "parts": parts}]}
        system = self.config.system_prompt if system_prompt is None else system_prompt
        if system:
            body["systemInstruction"] = {"parts": [{"text": system}]}
        url, headers = await self._where()
        try:
            data = await self._post(
                lambda: make_async_client(self.config),
                url,
                headers,
                {"temperature": temperature, "thinkingConfig": self._thinking},
                lambda settings: {**body, "generationConfig": {"maxOutputTokens": max_tokens, **settings}},
            )
        except ProviderError as e:
            if self.config.use_vertex and e.error_type == "http_404":
                raise ProviderError(
                    f"Google has no model {self.model!r} in the region {self._location!r}. Check its name in VLM "
                    f"Settings, or set the region to global, us or eu. ({e})",
                    error_type="http_404",
                ) from e
            raise
        return self._answer(data)

    async def _where(self) -> Tuple[str, Dict[str, str]]:
        """The address to ask, and the header that says who asks."""
        if not self.config.use_vertex:
            return f"{self._address}/v1beta/models/{self.model}:generateContent", self._key
        if not self.config.vertex_project:
            raise ProviderError("Vertex requires vertex_project", error_type="config", retryable=False)
        token = await _get_vertex_access_token(self.config)
        place = f"projects/{self.config.vertex_project}/locations/{self._location}"
        return (
            f"{self._address}/v1/{place}/publishers/google/models/{self.model}:generateContent",
            {"Authorization": f"Bearer {token}"},
        )

    @staticmethod
    def _answer(data: Dict[str, Any]) -> Dict[str, Any]:
        first = (data.get("candidates") or [{}])[0]
        parts = (first.get("content") or {}).get("parts") or []
        finish = str(first.get("finishReason") or "").removeprefix("FINISH_REASON_")
        blocked = (data.get("promptFeedback") or {}).get("blockReason")
        usage = data.get("usageMetadata") or {}
        counted = ("promptTokenCount", "candidatesTokenCount", "thoughtsTokenCount")
        return {
            "caption": "".join(part.get("text") or "" for part in parts if not part.get("thought")),
            "tokens": sum(usage.get(name) or 0 for name in counted),
            "truncated": finish == "MAX_TOKENS",
            "refused": blocked or (finish if finish in _REFUSED else ""),
        }

    async def test_connection(self) -> Dict[str, Any]:
        if self.config.use_vertex:
            return await self._test_vertex()
        return await self._test_public()

    async def _test_public(self) -> Dict[str, Any]:
        try:
            async with make_async_client(self.config, timeout=10.0) as client:
                resp = await client.get(f"{self._address}/v1beta/models", headers=self._key)
            if resp.status_code == 400:  # Google's answer to a wrong key
                return {"status": "error", "error": "The service did not accept the key", "error_type": "auth"}
            return connection_report(resp, lambda data: _gemini_names(data.get("models")))
        except Exception as e:
            return {"status": "error", "error": request_problem(e), "error_type": "connection"}

    async def _test_vertex(self) -> Dict[str, Any]:
        try:
            token = await _get_vertex_access_token(self.config)
            async with make_async_client(self.config, timeout=10.0) as client:
                resp = await client.get(
                    f"{self._address}/v1/publishers/google/models", headers={"Authorization": f"Bearer {token}"}
                )
            if resp.status_code == 200:
                return {"status": "ok", "models": _gemini_names(resp.json().get("publisherModels")), "note": "Vertex AI"}
            # The login itself worked, or there would be no token.
            return {"status": "ok", "models": [], "note": f"Vertex auth OK, model list HTTP {resp.status_code}"}
        except ProviderError as e:
            return {"status": "error", "error": str(e), "error_type": e.error_type}
        except Exception as e:
            return {"status": "error", "error": request_problem(e), "error_type": "connection"}

    async def list_models(self) -> List[str]:
        result = await self.test_connection()
        return result.get("models", [])


def _gemini_names(listed: Any) -> List[str]:
    names = [str(entry.get("name") or "") for entry in listed or []]
    return [name.split("/")[-1] for name in names if "gemini" in name.lower()]
