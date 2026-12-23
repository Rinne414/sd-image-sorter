"""What the three description services share: asking, and what to do with the answer.

A service returns ``{"caption", "tokens"}`` and, when it applies, ``"truncated"``
(it stopped at the token limit), ``"refused"`` (its code word for having
declined) and ``"said"`` (what it declined with, when that comes apart from the
text). Everything after that is the same for all of them and lives here.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any, Callable, Dict, FrozenSet, List, Mapping, Optional, Tuple

import httpx

from vlm_providers import turned_down
from vlm_providers.base import ProviderError, VLMProvider, VLMResult, encode_image_base64, request_problem
from vlm_providers.cut_off import without_fragment
from vlm_providers.refusals import did_not_describe, is_refusal

logger = logging.getLogger(__name__)

REFUSED = "nsfw_refused"
RAN_OUT = "truncated_empty_response"
EMPTY = "empty_response"


def _raise_for_status(resp: httpx.Response) -> None:
    if resp.status_code == 200:
        return
    detail = resp.text[:300]
    if resp.status_code == 429:
        raise ProviderError("Rate limited", error_type="rate_limit", retryable=True)
    if resp.status_code >= 500:
        raise ProviderError(f"Server error {resp.status_code}: {detail}", error_type="server_error", retryable=True)
    if resp.status_code == 401:
        raise ProviderError(f"The service did not accept the key: {detail}", error_type="auth")
    raise ProviderError(f"HTTP {resp.status_code}: {detail}", error_type=f"http_{resp.status_code}")


async def _send(client: httpx.AsyncClient, url: str, payload: Dict[str, Any], headers: Dict[str, str]) -> httpx.Response:
    async with client as service:
        try:
            return await service.post(url, json=payload, headers=headers)
        except httpx.TimeoutException:
            raise ProviderError("Request timed out", error_type="timeout", retryable=True)
        except httpx.ConnectError as e:
            raise ProviderError(f"Connection failed: {e}", error_type="connection", retryable=True)
        except (httpx.LocalProtocolError, UnicodeEncodeError) as e:
            raise ProviderError(request_problem(e), error_type="config")
        except httpx.RequestError as e:
            raise ProviderError(f"Request error: {e}", error_type="network", retryable=True)


def connection_report(resp: httpx.Response, models: Callable[[Any], List[str]]) -> Dict[str, Any]:
    """What a connection test found out, from the service's answer to "which models do you have?"."""
    if resp.status_code == 200:
        try:
            return {"status": "ok", "models": models(resp.json())}
        except (ValueError, AttributeError, TypeError):
            return {"status": "error", "error": "The address did not answer like an AI service. Check it.",
                    "error_type": "parse_error"}
    if resp.status_code in (401, 403):
        return {"status": "error", "error": "The service did not accept the key", "error_type": "auth"}
    if resp.status_code == 429:
        return {"status": "error", "error": "Rate limited", "error_type": "rate_limit"}
    if resp.status_code >= 500:
        return {"status": "error", "error": f"Server error {resp.status_code}", "error_type": "server_error"}
    return {
        "status": "ok",
        "models": [],
        "key_checked": False,
        "note": f"The service answered without a list of models (HTTP {resp.status_code}); the key was not checked",
    }


class ChatService(VLMProvider):
    """A service that is asked over HTTP. Subclasses say how; the run is the same."""

    # The model asked when the model field is empty ("" = there is none).
    default_model: str = ""
    # What helps when a model used up its tokens before it answered.
    ran_out_advice: str = "Increase Caption max tokens in VLM Settings, or pick a model that thinks less."
    # Settings a model may turn down, with the words services use for them.
    spoken: Mapping[str, Tuple[str, ...]] = {}
    # Those among them that a service turns down for their name, whatever the value.
    renamed: FrozenSet[str] = frozenset()

    @property
    def model(self) -> str:
        return self.config.model or self.default_model

    async def _ask_about_picture(self, image_b64: str, question: str) -> Dict[str, Any]:
        raise NotImplementedError

    async def _ask_in_text(
        self, prompt: str, *, system_prompt: str, max_tokens: int, temperature: float
    ) -> Dict[str, Any]:
        raise NotImplementedError

    async def _post(
        self,
        connect: Callable[[], httpx.AsyncClient],
        url: str,
        headers: Dict[str, str],
        settings: Mapping[str, Any],
        body: Callable[[Dict[str, Any]], Dict[str, Any]],
    ) -> Dict[str, Any]:
        """Send ``body(settings)``; ask again at once without a setting this model turns down."""
        key = (url, self.model)
        marks = {name: (name, "" if name in self.renamed else repr(value)) for name, value in settings.items()}
        left_out = frozenset(name for name, mark in marks.items() if mark in turned_down.known(key))
        while True:
            sent = {name: value for name, value in settings.items() if value is not None and name not in left_out}
            resp = await _send(connect(), url, body(sent), headers)
            named = turned_down.named(sent, self.spoken, resp.text) if resp.status_code in (400, 422) else frozenset()
            if not named:
                break
            logger.info("Model %s does not take %s; asking without it", self.model, ", ".join(sorted(named)))
            left_out |= named
        _raise_for_status(resp)
        turned_down.remember(key, frozenset(marks[name] for name in left_out))
        try:
            return resp.json()
        except ValueError:
            raise ProviderError("Invalid JSON response", error_type="parse_error")

    async def caption_image(self, image_path: str, *, tags: Optional[List[str]] = None) -> VLMResult:
        """Ask until there is a description, an error that asking again cannot fix, or no attempt left."""
        image_b64 = encode_image_base64(image_path, self.config.max_image_size)
        question = self.build_user_message(tags)
        other_question = self.config.nsfw_retry_prompt
        result = VLMResult()
        spent = 0
        wait = 0.0

        for attempt in range(max(0, self.config.max_retries) + 1):
            if attempt:
                await asyncio.sleep(wait)
            wait = self.config.retry_delay_seconds
            try:
                answer = await self._ask_about_picture(image_b64, question)
            except ProviderError as e:
                result = VLMResult(error=str(e), error_type=e.error_type, retries_used=attempt + 1)
                wait *= attempt + 1
                ask_again = e.retryable
            else:
                spent += int(answer.get("tokens") or 0)
                result = self._read(answer, attempt)
                ask_again = result.error_type == EMPTY
                if result.error_type == REFUSED and other_question:
                    question, other_question, ask_again = other_question, "", True
            if not ask_again:
                break

        result.tokens_used = spent
        result.model = self.model
        return result

    def _read(self, answer: Dict[str, Any], attempt: int) -> VLMResult:
        """The answer as a result: a description, or an error that says what happened."""
        text = str(answer.get("caption") or "").strip()
        truncated = bool(answer.get("truncated"))
        reason, said = answer.get("refused"), str(answer.get("said") or "")
        result = self.parse_output(text)
        if reason or said or is_refusal(result.caption or text):
            code = f"The model refused to describe this picture ({reason})"
            result = VLMResult(
                error=code if reason else did_not_describe(said or text),
                error_type=REFUSED, retries_used=attempt + 1, raw_text=text,
            )
        elif text:
            result = without_fragment(result) if truncated else result
            result.retries_used = attempt
            if truncated and not (result.caption or result.tags):
                result.error, result.error_type = self._ran_out("finishing one sentence"), RAN_OUT
        elif truncated:
            result = VLMResult(
                error=self._ran_out("producing answer content"), error_type=RAN_OUT, retries_used=attempt
            )
        else:
            result = VLMResult(error="Empty response after all retries", error_type=EMPTY, retries_used=attempt + 1)
        result.truncated = truncated
        return result

    def _ran_out(self, before: str) -> str:
        return (
            f"Model {self.model or '<unspecified>'!r} exhausted the {self.config.caption_max_tokens}-token "
            f"caption budget before {before}. {self.ran_out_advice}"
        )

    async def generate_text(
        self, prompt: str, *, system_prompt: str = "", max_tokens: int = 2048, temperature: float = 0.1
    ) -> VLMResult:
        try:
            answer = await self._ask_in_text(
                str(prompt or ""), system_prompt=system_prompt, max_tokens=max_tokens, temperature=temperature
            )
        except ProviderError as e:
            return VLMResult(error=str(e), error_type=e.error_type, model=self.model)
        text = str(answer.get("caption") or "").strip()
        result = VLMResult(
            caption=text,
            raw_text=text,
            tokens_used=int(answer.get("tokens") or 0),
            model=self.model,
            truncated=bool(answer.get("truncated")),
        )
        if refused := answer.get("refused") or answer.get("said"):
            result.error, result.error_type = f"The model refused this request ({refused})", "refused"
        elif not text:
            result.error, result.error_type = "Provider returned an empty text response", EMPTY
        return result
