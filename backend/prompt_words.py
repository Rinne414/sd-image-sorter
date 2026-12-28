"""The words of a prompt, however they are written there.

Commas part a prompt into pieces, and a piece is stored as it is written:
"1.2::year 2026::", "fate \\(series\\", or the end of one line with the start of the
next. Somebody who looks for a word means the plain one, so a prompt also has its
plain words: line breaks and NovelAI's | part them as well, brackets and weights
are off, a bracket that opens is closed again. What stands under a negative
weight ("-1::jacket::") was kept out of the picture and is no word of its prompt.

Standard library only: the database helpers import from here.
"""

import re
from functools import lru_cache
from typing import FrozenSet, Iterator, List, Optional, Set, Tuple

_LINES = re.compile(r"[,|\r\n]+")
# Brackets that weigh, ends of a weight, and NovelAI's 1.2:: in front of what it weighs.
_BEFORE = re.compile(
    r"(?:::|[\s()\[\]{}])*(?:(?:\d+(?:\.\d*)?|\.\d+)\s*::)?[\s()\[\]{}]*"
)
_AGAINST = re.compile(r"(?<!\w)-(?:\d+(?:\.\d*)?|\.\d+)\s*::.*?(?:::|$)", re.DOTALL)
_WEIGHT_BEHIND = re.compile(r":\d+(?:\.\d*)?$")
_CLOSES = " \t()[]{}"
_BETWEEN_WORDS = re.compile(r"[\s()\\]+")


def normalize_prompt_token(token: str) -> str:
    """Normalize a prompt token for consistent matching.

    Rules:
    1. Convert to lowercase
    2. Replace underscores with spaces
    3. Strip whitespace

    Example: "Best_quality" = "best quality" = "BeStQualITY" -> "best quality"
    """
    return token.lower().replace("_", " ").strip()


def _without_tags(prompt: str) -> str:
    """The prompt without XML-like tags and LoRA tags."""
    text = re.sub(r"<[^<>]+>[^<]*</[^<>]+>", "", prompt)
    text = re.sub(r"<lora:[^<>]+>", "", text)
    return re.sub(r"<[^<>]+>", "", text)


# The same words stand in thousands of prompts of a library.
@lru_cache(maxsize=32768)
def _piece(token: str) -> Optional[Tuple[str, str]]:
    """What stands between two commas: (as written, as a token), without its weight."""
    clean = token.strip().lstrip("(").rstrip(")")
    clean = re.sub(r":\d+(?:\.\d*)?\)?$", "", clean).strip()
    normalized = normalize_prompt_token(clean)
    # A single character is no token.
    return (clean, normalized) if len(clean) > 1 and len(normalized) > 1 else None


def prompt_pieces(prompt: Optional[str]) -> List[Tuple[str, str]]:
    """The pieces of a prompt between its commas, in order: (as written, as a token).

    Without weights and LoRA tags; a piece of a single character is no token.
    """
    if not prompt:
        return []
    return [
        piece for part in _without_tags(prompt).split(",") if (piece := _piece(part))
    ]


def _cut_end(text: str) -> str:
    """``text`` without the brackets and :: it ends with."""
    end = len(text)
    while end:
        if text[end - 1] in _CLOSES:
            end -= 1
        elif text.endswith("::", 0, end):
            end -= 2
        else:
            break
    return text[:end]


def _closed(word: str) -> str:
    """One space between words, no backslashes, and every bracket that opens closed."""
    word = " ".join(word.replace("\\", "").split())
    return word + ")" * (word.count("(") - word.count(")"))


@lru_cache(maxsize=32768)
def _plain(line: str) -> str:
    text = normalize_prompt_token(line.replace("\\", ""))
    text = _cut_end(text[_BEFORE.match(text).end() :])
    return _closed(_cut_end(_WEIGHT_BEHIND.sub("", text)))


def _plain_words(text: str) -> Iterator[str]:
    """The plain words of a prompt that has no tags in it any more."""
    if "::" in text:
        text = _AGAINST.sub(",", text)
    return (word for line in _LINES.split(text) if len(word := _plain(line)) > 1)


def plain_prompt_words(prompt: Optional[str]) -> Set[str]:
    """The words of a prompt without weights, brackets that weigh and line breaks."""
    return set(_plain_words(_without_tags(prompt))) if prompt else set()


def has_words_against(text: Optional[str]) -> bool:
    """Does something stand under a negative weight?"""
    return bool(text and "::" in text and _AGAINST.search(text))


def extract_prompt_tokens(prompt: Optional[str]) -> Set[str]:
    """Everything a prompt is found by: its pieces as written, and its plain words."""
    return {token for _written, token in prompt_pieces(prompt)} | plain_prompt_words(
        prompt
    )


@lru_cache(maxsize=256)
def asked_words(word: str) -> Tuple[FrozenSet[str], str]:
    """How a word that is looked for may stand among the tokens, and the longest part all ways share."""
    written = normalize_prompt_token(word)
    words = frozenset(form for form in (written, _closed(written)) if len(form) > 1)
    return words, max(
        _BETWEEN_WORDS.split(written), key=len
    )


def has_prompt_word(text: Optional[str], word: str) -> bool:
    """Is ``word`` one of ``extract_prompt_tokens(text)``? Reads only the pieces it may stand in."""
    if not text:
        return False
    wanted, part = asked_words(word)

    def may_hold(piece: str) -> bool:
        return part in piece.lower().replace("_", " ").replace("\\", "")

    if not may_hold(text):
        return False
    text = _without_tags(text)
    for piece in filter(may_hold, text.split(",")):
        found = _piece(piece)
        if found and found[1] in wanted:
            return True
    if "::" in text:
        text = _AGAINST.sub(",", text)
    return any(_plain(line) in wanted for line in _LINES.split(text) if may_hold(line))
