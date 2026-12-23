"""Who belongs together in a library: the characters of a series, the costumes of a character.

A tagger says who is on a picture and hardly ever what series that is from, so a
library has hu_tao_(genshin_impact) but no genshin_impact. The bundled catalog
(``danbooru_catalog``) knows the series of a character, and which tags are the same
one in another costume. A search for 原神 finds the characters through this.
"""

from __future__ import annotations

import re
from collections import defaultdict
from typing import Collection, Dict, List

import danbooru_catalog
from services import tag_suggest_service

_WORD = re.compile(r"[^\W_]+")
_SERIES = 3  # what Danbooru calls a copyright


class Cast:
    """The characters among ``tags`` by what they belong to."""

    def __init__(self, tags: Collection[str]) -> None:
        self._tags = tags
        self._is_sorted = False
        self._series: Dict[str, List[str]] = defaultdict(list)
        self._costumes: Dict[str, List[str]] = defaultdict(list)
        self._found: Dict[str, List[str]] = {}

    def of(self, tag: str) -> List[str]:
        """The characters of the series ``tag`` and of its parts, or the costumes of ``tag``."""
        found = self._found.get(tag)
        if found is None:
            found = self._found[tag] = self._look_for(tag)
        return found

    def _look_for(self, tag: str) -> List[str]:
        if danbooru_catalog.get_character(tag):
            self._sort()
            return self._costumes.get(tag, [])
        if not _is_series(tag):
            return []
        self._sort()
        return [
            character
            for series, characters in self._series.items()
            if series == tag or _is_part(series, tag)
            for character in characters
        ]

    def _sort(self) -> None:
        """Most searches name nobody, so this waits for the first that does."""
        if self._is_sorted:
            return
        self._is_sorted = True
        for tag in self._tags:
            character = danbooru_catalog.get_character(tag)
            if character:
                self._series[str(character["copyright"])].append(tag)
                for wearer in _wearers(tag, str(character["parent_tag"])):
                    self._costumes[wearer].append(tag)


def _wearers(tag: str, parent: str) -> List[str]:
    """The character that ``tag`` is a costume of, and whose costume that may be in turn."""
    wearers: List[str] = []
    while parent and parent != tag and parent not in wearers:
        wearers.append(parent)
        character = danbooru_catalog.get_character(parent)
        parent = str(character["parent_tag"]) if character else ""
    return wearers


def _is_part(series: str, whole: str) -> bool:
    """honkai:_star_rail is a part of honkai_(series), and vinland_saga none of saga: a
    whole has its name in all its parts and at least as many pictures as each of them."""
    name, words = _name(whole), _name(series)
    if not name or not any(
        words[at : at + len(name)] == name for at in range(len(words) - len(name) + 1)
    ):
        return False
    return _posts(whole) >= _posts(series)


def _name(series: str) -> List[str]:
    return _WORD.findall(series.removesuffix("_(series)"))


def _is_series(tag: str) -> bool:
    return _in_vocabulary(tag)[1] == _SERIES or danbooru_catalog.is_series(tag)


def _posts(tag: str) -> int:
    """How many pictures Danbooru has with ``tag``."""
    return _in_vocabulary(tag)[0]


def _in_vocabulary(tag: str) -> tuple[int, int]:
    """How many pictures Danbooru has with ``tag``, and of what kind it is there."""
    at = (tag_suggest_service.get_vocab_tag_index() or {}).get(tag)
    if at is None:
        return 0, -1
    _tag, posts, code, _aliases = (tag_suggest_service._VOCAB or [])[at]
    return posts, code
