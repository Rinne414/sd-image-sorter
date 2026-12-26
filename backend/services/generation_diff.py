"""What changed between two pictures: the question asked while iterating.

A person generating variations changes one or two things per try (a word, the
CFG, a LoRA weight) and then cannot tell which try had what. This compares the
generation data of two pictures and returns only the differences, in the terms
the person set: prompt words added, removed or weighed otherwise, settings that differ, LoRAs
added, removed or re-weighted. The seed is reported apart: it differs on almost
every try and says nothing about what the person changed.

Pure functions over the stored rows; nothing is read from the picture files.
"""

from __future__ import annotations

import json
import re
from typing import Any, Dict, List, Optional, Set, Tuple

# Settings compared, in the order shown. Each: (key shown, names it may have in parsed data).
_SETTINGS: Tuple[Tuple[str, Tuple[str, ...]], ...] = (
    ("steps", ("steps",)),
    ("sampler", ("sampler", "sampler_name")),
    ("scheduler", ("scheduler", "schedule_type", "noise_schedule")),
    ("cfg", ("cfg_scale", "cfg", "scale")),
    ("denoise", ("denoise", "denoising_strength", "strength")),
    ("clip_skip", ("clip_skip",)),
    ("size", ()),  # filled from width x height
)
_WEIGHT_SUFFIX = re.compile(r":\s*-?\d+(?:\.\d+)?\s*$")
# NovelAI writes the weight in front: 1.2::word::
_WEIGHT_PREFIX = re.compile(r"\s*-?\d+(?:\.\d+)?\s*::")
_OPENERS = frozenset("([{")
_OPENER_OF = {")": "(", "]": "[", "}": "{"}
# LoRA tags, and the marks of a prompt written in parts: <danbooru_tags> ... </danbooru_tags>
_MARKUP = re.compile(r"<lora:[^<>]+>|</?[a-z_][\w.-]*>", re.IGNORECASE)
_SINGLE_WORD = re.compile(r"\w+")


def _parsed(image: Dict[str, Any]) -> Dict[str, Any]:
    raw = image.get("metadata_json")
    try:
        data = json.loads(raw) if isinstance(raw, str) else (raw or {})
    except ValueError:
        data = {}
    parsed = data.get("_parsed") if isinstance(data, dict) else None
    return parsed if isinstance(parsed, dict) else {}


def _pairs(text: str) -> Dict[int, int]:
    """The place of each bracket that has a partner, and where that partner stands."""
    pairs: Dict[int, int] = {}
    waiting: Dict[str, List[int]] = {sign: [] for sign in _OPENERS}
    for at, sign in enumerate(text):
        if sign in _OPENERS:
            waiting[sign].append(at)
        elif sign in _OPENER_OF and waiting[_OPENER_OF[sign]]:
            start = waiting[_OPENER_OF[sign]].pop()
            pairs[start], pairs[at] = at, start
    return pairs


def _without_brackets(piece: str) -> str:
    """``piece`` without the brackets that only weigh it; the ones of a name stay: hina (blue archive)."""
    pairs = _pairs(piece)
    first, last = 0, len(piece) - 1
    while first <= last:
        if piece[first].isspace():
            first += 1
        elif piece[last].isspace():
            last -= 1
        elif piece[first] in _OPENERS and pairs.get(first, last) == last:
            if first in pairs:
                last -= 1
            first += 1
        elif piece[last] in _OPENER_OF and pairs.get(last, -1) < first:
            last -= 1
        else:
            break
    return piece[first : last + 1]


def _plain(piece: str) -> str:
    """One word of a prompt without weights. An escaped bracket belongs to a name and is written as it reads."""
    kept = piece.replace("\\(", "\x01").replace("\\)", "\x02")
    weight = _WEIGHT_PREFIX.match(kept)
    kept = kept[weight.end() if weight else 0 :].strip().removesuffix("::")
    kept = _without_brackets(_WEIGHT_SUFFIX.sub("", _without_brackets(kept)))
    return kept.replace("\x01", "(").replace("\x02", ")")


def pieces(prompt: Optional[str]) -> Dict[str, str]:
    """The words of a prompt, in order, each with what is written for it: ``{"rei": "1.2::rei::"}``."""
    text = _MARKUP.sub(",", str(prompt or "")).replace("\n", ",")
    found: Dict[str, str] = {}
    for piece in text.split(","):
        word = _plain(piece)
        if word:
            found.setdefault(word, piece)
    return found


def words(prompt: Optional[str]) -> List[str]:
    """A prompt as its comma-separated words, in order, without weight marks or LoRA tags."""
    return list(pieces(prompt))


def _word_key(word: str) -> str:
    return " ".join(word.lower().replace("_", " ").split())


def _text_change(before: Optional[str], after: Optional[str]) -> Dict[str, Any]:
    """The words added, removed and written with another weight; "reordered" when only their order differs."""
    old, new = pieces(before), pieces(after)
    old_by_key = {_word_key(word): written.strip() for word, written in old.items()}
    new_keys = [_word_key(word) for word in new]
    known = set(new_keys)
    change: Dict[str, Any] = {
        "added": [word for word in new if _word_key(word) not in old_by_key],
        "removed": [word for word in old if _word_key(word) not in known],
        "reweighted": [
            {"before": old_by_key[_word_key(word)], "after": written.strip()}
            for word, written in new.items()
            if _word_key(old_by_key.get(_word_key(word), written)) != _word_key(written)
        ],
    }
    has_same_words = not change["added"] and not change["removed"]
    change["reordered"] = has_same_words and list(old_by_key) != list(dict.fromkeys(new_keys))
    return change


def _in_common(first: Set[str], second: Set[str]) -> float:
    return len(first & second) / max(len(first), len(second), 1)


def is_similar(first: Optional[str], second: Optional[str]) -> bool:
    """Whether two prompts are tries at one idea: half of what stands between the commas is the same, or most
    single words are (a prompt written in sentences)."""
    pieces_of = [{_word_key(word) for word in words(text)} for text in (first, second)]
    words_of = [set(_SINGLE_WORD.findall(str(text or "").lower())) for text in (first, second)]
    return _in_common(*pieces_of) >= 0.5 or _in_common(*words_of) >= 0.7


def _number(value: Any) -> Any:
    """7.0 and 7 are the same setting; text stays text."""
    try:
        number = float(value)
    except (TypeError, ValueError):
        return str(value).strip() if value is not None else None
    return int(number) if number == int(number) else round(number, 4)


def _seed(value: Any) -> Optional[str]:
    """The seed as text, with every digit: as numbers two long ones in a row are the same."""
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    text = str("" if value is None else value).strip()
    return text.removesuffix(".0") or None


def _settings(image: Dict[str, Any]) -> Dict[str, Any]:
    params = _parsed(image).get("generation_params")
    params = params if isinstance(params, dict) else {}
    values: Dict[str, Any] = {}
    for key, names in _SETTINGS:
        for name in names:
            if params.get(name) not in (None, ""):
                values[key] = _number(params[name])
                break
    width = params.get("width") or image.get("width")
    height = params.get("height") or image.get("height")
    if width and height:
        values["size"] = f"{int(width)} x {int(height)}"
    values["model"] = image.get("checkpoint") or None
    values["seed"] = _seed(params.get("seed"))
    return values


def _loras(image: Dict[str, Any]) -> Dict[str, Optional[float]]:
    """LoRA name -> weight (None when the picture does not record one)."""
    found: Dict[str, Optional[float]] = {}
    for entry in _parsed(image).get("loras") or []:
        if isinstance(entry, dict) and entry.get("name"):
            weight = entry.get("weight")
            found[str(entry["name"])] = (
                _number(weight) if weight not in (None, "") else None
            )
        elif isinstance(entry, str) and entry:
            found[entry] = None
    if not found:
        try:
            names = json.loads(image.get("loras") or "[]")
        except ValueError:
            names = []
        found = {str(name): None for name in names if name}
    return found


def compare(before: Dict[str, Any], after: Dict[str, Any]) -> Dict[str, Any]:
    """What ``after`` has that ``before`` does not, and the other way round."""
    old, new = _settings(before), _settings(after)
    settings = [
        {"key": key, "before": old.get(key), "after": new.get(key)}
        for key in ("model", *(key for key, _names in _SETTINGS))
        if old.get(key) != new.get(key)
        and not (old.get(key) is None and new.get(key) is None)
    ]
    old_loras, new_loras = _loras(before), _loras(after)
    loras = {
        "added": [
            {"name": name, "weight": new_loras[name]}
            for name in new_loras
            if name not in old_loras
        ],
        "removed": [
            {"name": name, "weight": old_loras[name]}
            for name in old_loras
            if name not in new_loras
        ],
        "reweighted": [
            {"name": name, "before": old_loras[name], "after": new_loras[name]}
            for name in new_loras
            if name in old_loras and old_loras[name] != new_loras[name]
        ],
    }
    prompt = _text_change(before.get("prompt"), after.get("prompt"))
    negative = _text_change(before.get("negative_prompt"), after.get("negative_prompt"))
    has_data = bool(after.get("prompt") or new.get("steps")) and bool(
        before.get("prompt") or old.get("steps")
    )
    changed = bool(
        settings
        or any(loras.values())
        or any(prompt.values())
        or any(negative.values())
    )
    return {
        "before": {"id": before.get("id"), "filename": before.get("filename")},
        "after": {"id": after.get("id"), "filename": after.get("filename")},
        "comparable": has_data,
        "same": has_data and not changed,
        "seed": {
            "before": old.get("seed"),
            "after": new.get("seed"),
            "same": old.get("seed") == new.get("seed"),
        },
        "settings": settings,
        "loras": loras,
        "prompt": prompt,
        "negative_prompt": negative,
    }
