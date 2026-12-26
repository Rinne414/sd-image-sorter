"""The words people say for the most used tags, in Chinese, Japanese and English.

``backend/assets/everyday_tag_names.csv`` was written for this program: for about
8,800 ordinary tags, 1,100 series and 2,500 characters the word somebody would
actually type or expect to read ("umbrella" is 伞, also 雨伞 and 阳伞). The large alias
table beside it covers far more tags, but its first name is often a description or
a mistranslation, so for these tags the words here are shown and matched first
(``tag_suggest_service``, ``word_meanings``).

``fold`` makes two spellings of a word comparable: lower case, and simplified
characters for traditional ones, so 雨傘 finds what 雨伞 finds. Both the names and
the typed word go through it; what is shown on screen never does.
"""

from __future__ import annotations

import csv
import logging
from functools import lru_cache
from pathlib import Path
from typing import Dict, NamedTuple, Tuple

logger = logging.getLogger(__name__)

_ASSETS = Path(__file__).resolve().parent.parent / "assets"
NAMES_CSV = _ASSETS / "everyday_tag_names.csv"
CHARACTERS_TXT = _ASSETS / "traditional_to_simplified.txt"


class EverydayNames(NamedTuple):
    """What one tag is called: ``chinese`` is the name to show."""

    chinese: str
    also: Tuple[str, ...]
    japanese: Tuple[str, ...]
    english: Tuple[str, ...]
    # Those of the names, or the tag's own one, that are ordinary words: 日常 is a series,
    # but 日常服装 has nothing to do with it. They count when nothing stands beside them.
    alone: Tuple[str, ...] = ()
    # Those that read like a description (兔子洞): they count when the library has the tag.
    if_here: Tuple[str, ...] = ()

    @property
    def cjk(self) -> Tuple[str, ...]:
        """Every Chinese and Japanese name, the shown one first."""
        return tuple(dict.fromkeys((self.chinese, *self.also, *self.japanese)))


def _several(cell: str) -> Tuple[str, ...]:
    return tuple(name.strip() for name in cell.split("|") if name.strip())


@lru_cache(maxsize=1)
def rows() -> Dict[str, EverydayNames]:
    """``{tag: EverydayNames}``; empty when the file cannot be read."""
    found: Dict[str, EverydayNames] = {}
    try:
        with NAMES_CSV.open("r", encoding="utf-8-sig", newline="") as handle:
            for row in csv.DictReader(handle):
                tag = (row.get("tag") or "").strip()
                chinese = (row.get("zh") or "").strip()
                if tag and chinese:
                    found[tag] = EverydayNames(
                        chinese,
                        _several(row.get("zh_more") or ""),
                        _several(row.get("ja") or ""),
                        _several(row.get("en_more") or ""),
                        _several(row.get("alone") or ""),
                        _several(row.get("if_here") or ""),
                    )
    except (OSError, csv.Error, UnicodeDecodeError) as exc:
        logger.warning(
            "Everyday tag names could not be read from %s: %s", NAMES_CSV, exc
        )
        return {}
    return found


@lru_cache(maxsize=1)
def _simplified() -> Dict[int, str]:
    pairs: Dict[int, str] = {}
    try:
        for line in CHARACTERS_TXT.read_text(encoding="utf-8").splitlines():
            if line and not line.startswith("#"):
                traditional, _tab, simplified = line.partition("\t")
                pairs[ord(traditional)] = simplified
    except (OSError, UnicodeDecodeError, TypeError) as exc:
        logger.warning(
            "Traditional characters cannot be read as simplified ones: %s", exc
        )
        return {}
    return pairs


def fold(text: str) -> str:
    """``text`` as it is compared: lower case, simplified characters."""
    return text.lower().translate(_simplified())
