"""Which text is the prompt and which the negative prompt when a file mixes them up.

Newer encoders make both conditionings in one node (Qwen-Image 2.1, MiniMax),
prompt panels such as WeiLin hold both texts in one node, and some savers write
the prompt a second time after "Negative prompt:". Read naively, the prompt was
shown again as the negative prompt, or the list of faults became the prompt.

Two rules, in this order:

1. A text that both sides of the sampler lead to belongs to the side its input
   is named for (``negative_prompt`` is never the prompt), and an input named
   for the other side is not followed at all.
2. The same text on both sides is one side's text found twice, so it counts once.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

Traced = List[Dict[str, Any]]

_POSITIVE_KEYS = frozenset(
    {"positive", "pos", "positive_prompt", "positive_text", "prompt_positive", "text_positive"}
)
# In reading order. Names only a text can have: "negative_qwen_layers" is a setting.
_NEGATIVE_KEYS = (
    "negative_prompt",
    "negative",
    "neg_prompt",
    "neg",
    "negative_text",
    "prompt_negative",
    "text_negative",
)
# What a saver writes when it could not read the prompts itself.
_PLACEHOLDER = "unknown"


def _source(item: Dict[str, Any]) -> Tuple[Any, str]:
    return item.get("source_node_id"), str(item.get("source_key") or "").lower()


class PromptSidesMixin:
    """Keeps the prompt and the negative prompt apart."""

    @staticmethod
    def _channel_input(inputs: Dict[str, Any], channel: str) -> Any:
        """What a node takes in for one side; the Easy-Use pipes call them pos and neg."""
        value = inputs.get(channel)
        if value is None:
            value = inputs.get({"positive": "pos", "negative": "neg"}.get(channel, channel))
        return value

    @staticmethod
    def _names_other_side(key: str, side: Optional[str]) -> bool:
        """An input called negative_prompt never leads to the prompt, nor the other way round."""
        return key in (_POSITIVE_KEYS if side == "negative" else _NEGATIVE_KEYS)

    def _separate_prompt_sides(
        self, positive: Traced, negative: Traced, nodes: Dict[str, dict]
    ) -> Tuple[Traced, Traced]:
        """Rule 1, for the texts traced from the two inputs of one sampler."""
        shared = {_source(item) for item in positive} & {_source(item) for item in negative}
        shared = {source for source in shared if source[0] is not None}
        if not shared:
            return positive, negative
        positive = [i for i in positive if _source(i) not in shared or _source(i)[1] not in _NEGATIVE_KEYS]
        negative = [i for i in negative if _source(i) not in shared or _source(i)[1] not in _POSITIVE_KEYS]
        kept = {_source(item) for item in positive}
        if negative and all(_source(item) in kept for item in negative):
            # Everything the negative side led to is the prompt itself: only an
            # input of those nodes that is named for the negative can say more.
            node_ids = dict.fromkeys(item["source_node_id"] for item in negative)
            negative = [text for node_id in node_ids for text in self._own_negative_texts(node_id, nodes)]
        return positive, negative

    def _own_negative_texts(self, node_id: str, nodes: Dict[str, dict]) -> Traced:
        """The negative prompt written on, or wired into, one node."""
        node = nodes.get(node_id) or {}
        inputs = node.get("inputs") if isinstance(node.get("inputs"), dict) else {}
        for key in _NEGATIVE_KEYS:
            value = inputs.get(key)
            if isinstance(value, str) and value.strip():
                return [{
                    "text": value,
                    "source_node_id": node_id,
                    "source_class_type": node.get("class_type", ""),
                    "source_key": key,
                }]
            if isinstance(value, (list, tuple)) and len(value) >= 2:
                return self._trace_texts_with_source(list(value), nodes, side="negative")
        return []

    def _count_once(self, prompt: Any, negative: Any) -> Tuple[Any, Any]:
        """Rule 2, for the two texts read from one file."""
        if not isinstance(prompt, str) or not isinstance(negative, str):
            return prompt, negative
        if not prompt.strip() or prompt.split() != negative.split():
            return prompt, negative
        if prompt.strip().lower() == _PLACEHOLDER:
            return None, None
        if self._looks_like_negative_prompt(prompt):
            return None, negative
        return prompt, None

    @staticmethod
    def _without_placeholders(prompt: Optional[str], negative: Optional[str]) -> Tuple[Optional[str], Optional[str]]:
        """Neither text when a saver wrote "unknown" for both."""
        texts = {str(prompt or "").strip().lower(), str(negative or "").strip().lower()}
        return (None, None) if texts == {_PLACEHOLDER} else (prompt, negative)
