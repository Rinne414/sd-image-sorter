"""Four hundred searches as people type them, read with the bundled lists.

``fixtures/typed_sentences.jsonl`` holds one search a line, the things it wants
("want") and the things it does not want ("without"). A language model that had
not seen the program wrote them, one by one, in the voices of many people. Every
one is read right and has to stay so when a name or a rule is added. An unwanted
thing read as a wanted one is the worst this search can do: it brings the very
pictures that were not asked for.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Dict, List, Sequence

from services import typed_words, word_meanings
from services.everyday_names import fold
from services.typed_word_lists import PEOPLE

SENTENCES = Path(__file__).parent / "fixtures" / "typed_sentences.jsonl"


def is_phrase(stems: Sequence[str]) -> bool:
    """Known without any library: the names of the everyday tags."""
    return word_meanings.CALLED in word_meanings.english(" ".join(stems)).values()


def is_same(thing: str, word: str) -> bool:
    """帽子 and 戴帽子, "cats" and "black cat" are about the same thing."""
    a, b = fold(thing), fold(word)
    if a in b or (b and b in a) or (a in PEOPLE and b in PEOPLE):
        return True
    if word_meanings.is_cjk(a + b):
        return False
    first, second = (set(word_meanings.latin_words(text)) for text in (a, b))
    return bool(first and second) and (first <= second or second <= first)


def wrong(row: Dict[str, List[str]]) -> List[str]:
    """The things of this search that are not read as they are meant."""
    words = typed_words.split(row["q"], is_phrase, lambda tag: True)
    wanted = [word.typed for word in words if not word.without]
    unwanted = [w.typed if w.without else w.absent for w in words if w.without or w.absent]
    return [
        *(t for t in row["want"] if not any(is_same(t, word) for word in wanted)),
        *(f"-{t}" for t in row["without"] if not any(is_same(t, w) for w in unwanted)),
    ]


def test_every_sentence_is_read_as_it_is_meant():
    rows = [json.loads(line) for line in SENTENCES.read_text("utf-8").splitlines()]
    failed = {row["q"]: missed for row in rows if (missed := wrong(row))}

    assert len(rows) > 400
    assert failed == {}
