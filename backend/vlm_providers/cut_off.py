"""What is whole in an answer that stopped at the token limit.

Such an answer ends in the middle of a sentence or a tag. Saved as it is, "A
girl with long" would be learned as a caption. A low limit is also a simple way
to ask for short descriptions, so what is whole is kept instead of thrown away.
"""

from __future__ import annotations

import re
from dataclasses import replace

from vlm_providers.base import VLMResult

# A full stop inside a number or a version ("3.5", "v1.0") ends nothing.
_SENTENCE_END = re.compile(r"(?:[.!?\u2026][\"')\u201d\u2019]*(?=\s|$)|[\u3002\uff01\uff1f][\"'\u201d\u300d\u300f\uff09]*)")
_TAIL_CHARS = 12


def _whole_sentences(text: str) -> str:
    ends = [found.end() for found in _SENTENCE_END.finditer(text)]
    return text[: ends[-1]] if ends else ""


def without_fragment(result: VLMResult) -> VLMResult:
    """The result without the tag or the sentence the answer broke off in."""
    answer = result.raw_text.rstrip()
    if result.tags and answer.endswith(result.tags[-1]):
        return replace(result, tags=result.tags[:-1])
    if result.caption and answer.endswith(result.caption[-_TAIL_CHARS:].rstrip()):
        return replace(result, caption=_whole_sentences(result.caption))
    return result
