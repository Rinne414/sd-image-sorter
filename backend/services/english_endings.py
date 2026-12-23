"""English words without their endings: "dresses" is dress, "sitting" is sit.

A search, a tag and a prompt are compared word by word, each without its ending.
Cutting letters off blindly joins words that have nothing to do with each other
(staring and star, shorts and short) and parts others that belong together
(witches and witch). So a list of words says which bases there are, and among
the possible ones the first that is in it wins. A word nobody listed loses its
ending, and an "e" before it, by the rules of spelling alone: the same way in
every text, though what is left may be no word (captur).
"""

from __future__ import annotations

import re
from string import ascii_lowercase
from typing import Collection, Dict, Iterable, List, Set

# Something else than the word without its ending: glasses are no glass. Most
# words of that kind need no entry, see ``Endings.stem`` and ``is_thing``.
_WHOLE = frozenset(
    "glasses clothes shorts pants tights briefs overalls jeans trousers lens news series species "
    "earring legging stocking evening morning ceiling building bedding pudding wedding "
    "lightning lighting painting icing boxing facing waving being wearing during rating bearing "
    "browning casing rocking rearing sounding matching presenting coaching fingering fisting "
    "milking nursing nothing something anything everything "
    "united tired toned sided handed footed toed breasted cocked rugged "
    "canvas christmas atlas alias bias texas pancreas chaos cosmos rhinoceros".split()
)
_UNUSUAL = {
    "clothing": "clothes",
    "women": "woman",
    "men": "man",
    "children": "child",
    "feet": "foot",
    "teeth": "tooth",
    "mice": "mouse",
    "geese": "goose",
    "lying": "lie",
    "dying": "die",
    "tying": "tie",
    "wives": "wife",
    "knives": "knife",
    "lives": "life",
    "booties": "bootie",
    "mating": "mate",
    "mated": "mate",
}
# Two ways to write one word; most tags have the second.
_SPELLED = {
    "colour": "color",
    "gray": "grey",
    "armour": "armor",
    "pyjama": "pajama",
    "moustache": "mustache",
    "jewellery": "jewelry",
    "theatre": "theater",
    "doughnut": "donut",
}
_OTHER_SPELLING = re.compile("|".join(_SPELLED))
_VOWEL = re.compile(r"[aeiouy]")
# hop, wav: an "e" went before the ending (hoping, waving), or the last letter doubled.
_SHORT = re.compile(r"[^aeiou]*[aeiouy][^aeiouwxy]")
_LOST_AN_E = tuple("c v u z bl dl fl gl kl pl tl at iz dg lg rg".split())
_LEAST = 3  # letters of a base


class Endings:
    """What words are without their endings, judged by the words of the tags.

    ``words``: every word there is. ``tags``: those that are a tag by themselves.
    """

    def __init__(self, words: Iterable[str], tags: Collection[str]) -> None:
        self._known = frozenset(words)
        self._stems: Dict[str, str] = {}
        self._things = frozenset(self.singular(tag) for tag in tags)

    def singular(self, word: str) -> str:
        """``word`` (lower case) without the ending of a plural."""
        word = _OTHER_SPELLING.sub(lambda found: _SPELLED[found.group()], word)
        if word in _UNUSUAL:
            return _UNUSUAL[word] if not word.endswith(("ing", "ed")) else word
        if len(word) <= _LEAST or word in _WHOLE or word[-1] != "s" or word[-2] == "s":
            return word
        if word.endswith(("is", "us")):  # bikinis, but not iris or octopus
            return self._first_known([word[:-1]]) or word
        bases = _singulars(word)
        base = self._first_known(bases) or bases[0]
        return _UNUSUAL.get(base, base)

    def stem(self, word: str) -> str:
        """``word`` (lower case) without any ending."""
        found = self._stems.get(word)
        if found is None:
            found = self._plain_verb(self.singular(word))
            if found not in self._known and len(found) > _LEAST:
                found = found.removesuffix("e")
            self._stems[word] = found
        return found

    def is_thing(self, word: str) -> bool:
        """Whether ``word``, one or many, is a tag by itself."""
        return self.singular(word) in self._things

    def _first_known(self, bases: List[str]) -> str:
        return next((b for b in bases if len(b) >= _LEAST and b in self._known), "")

    def _plain_verb(self, word: str) -> str:
        """hugging and hugged -> hug; holding -> hold; dancing -> dance."""
        if word in _UNUSUAL:
            return _UNUSUAL[word]
        if word in _WHOLE or not word.isalpha():
            return word
        for ending in ("ing", "ed"):
            left = word[: -len(ending)]
            if not word.endswith(ending) or word.endswith("eed"):
                continue
            if len(left) < _LEAST - 1 or not _VOWEL.search(left):
                continue
            bases = [base for base in _verbs(left, ending) if len(base) >= _LEAST]
            base = self._first_known(bases) or (bases[0] if bases else word)
            # Fish and fishing are two tags: two words.
            return word if {word, base} <= self._things else base
        return word


def _singulars(word: str) -> List[str]:
    """What a word in -s may be the plural of, the likeliest first."""
    if word.endswith("ies"):
        return [word[:-3] + "y", word[:-1]]
    if word.endswith("ves"):
        return [word[:-1], word[:-3] + "f", word[:-3] + "fe"]
    if word.endswith(("ches", "shes", "sses", "xes", "oes")):
        return [word[:-2], word[:-1]]
    if word.endswith(("ses", "zes")):
        return [word[:-1], word[:-2]]
    return [word[:-1]]


def _verbs(left: str, ending: str) -> List[str]:
    """What may stand before "ing" or "ed", the likeliest first."""
    if ending == "ed" and left[-1] == "i":  # tied, fried
        return (
            [left + "e", left[:-1] + "y"]
            if len(left) <= 2
            else [left[:-1] + "y", left + "e"]
        )
    if len(left) > 2 and left[-1] == left[-2] and left[-1] not in "aeiou":
        once = left[:-1]
        return [left, once] if left[-1] in "lsz" else [once, left]
    if _SHORT.fullmatch(left) or left.endswith(_LOST_AN_E) or len(left) == 2:
        return [left + "e", left]
    return [left, left + "e"]


def slips(word: str) -> Set[str]:
    """All that ``word`` may be with one slip of the keys: a letter too many, too few, wrong or swapped."""
    parts = [(word[:at], word[at:]) for at in range(len(word) + 1)]
    return {
        *(before + behind[1:] for before, behind in parts if behind),
        *(
            before + behind[1] + behind[0] + behind[2:]
            for before, behind in parts
            if len(behind) > 1
        ),
        *(
            before + letter + rest
            for before, behind in parts
            for letter in ascii_lowercase
            for rest in (behind, behind[1:])
        ),
    } - {word}


def written(stem: str) -> List[str]:
    """Pieces of text one of which stands in every way to write a word with this stem."""
    pieces = [stem]
    if stem.endswith("y"):
        pieces.append(stem[:-1] + "ie")
    elif stem.endswith("e"):
        pieces.append(stem[:-1] + "ing")
    if stem.endswith(("f", "fe")):
        pieces.append(stem.rstrip("e")[:-1] + "ve")
    pieces += [word for word, base in _UNUSUAL.items() if base == stem]
    for other, usual in _SPELLED.items():
        pieces += [piece.replace(usual, other) for piece in pieces if usual in piece]
    return pieces
