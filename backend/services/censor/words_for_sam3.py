"""What people type for SAM 3, in the English it understands.

SAM 3 reads English only. A Chinese or Japanese word is looked up in the word
list the search already uses (头发 is hair, 帽子 is hat); a word the list does not
have is refused with its name, because the model would answer "nothing found".
"""

from __future__ import annotations

import re
from typing import List, NamedTuple, Optional

from services import everyday_names, word_meanings
from services.typed_word_lists import COLOUR_WORDS

# Where the search means a tag (1girl, english_text) and SAM 3 needs the plain word,
# and what the list leaves out because it is no tag. Simplified, as fold() writes it.
_PLAIN = {
    "人": "person",
    "人物": "person",
    "人像": "person",
    "人体": "person",
    "人間": "person",
    "女孩": "girl",
    "女孩子": "girl",
    "女生": "girl",
    "少女": "girl",
    "女の子": "girl",
    "女人": "woman",
    "女性": "woman",
    "男孩": "boy",
    "男生": "boy",
    "少年": "boy",
    "男人": "man",
    "男性": "man",
    "头": "head",
    "身体": "body",
    "手": "hand",
    "脚": "foot",
    "文字": "text",
    "字": "text",
    "动物": "animal",
    "衣服": "clothes",
    "服": "clothes",
    "胸": "breasts",
    "胸部": "breasts",
    "乳房": "breasts",
    "奶子": "breasts",
    "乳头": "nipple",
    "奶头": "nipple",
    "乳首": "nipple",
    "屁股": "buttocks",
    "臀部": "buttocks",
    "臀": "buttocks",
    "尻": "buttocks",
    "肛门": "anus",
    "下体": "genitalia",
    "阴部": "female genitalia",
    "小穴": "female genitalia",
    "女性器": "female genitalia",
    "阴茎": "penis",
    "鸡鸡": "penis",
    "肉棒": "penis",
    "男性器": "penis",
    "生殖器": "genitalia",
    "性器": "genitalia",
}
_BARE = ("裸露的", "露出的", "裸露", "露出")
_BETWEEN = re.compile(r"[,，、;；\n]+")


class SearchedWord(NamedTuple):
    """One thing to look for: as typed, and as SAM 3 is asked for it."""

    typed: str
    asked: str


class UnknownWord(ValueError):
    """A word the list cannot say in English."""

    def __init__(self, typed: str) -> None:
        super().__init__(
            f"SAM 3 只看得懂英文，词典里没有“{typed}”。请换个说法，或直接用英文写。"
            f" / SAM 3 only reads English and the word list does not have “{typed}”. "
            "Try another word, or write it in English."
        )


def read(typed: str) -> List[SearchedWord]:
    """Every thing in ``typed`` (parted by commas), each once."""
    words = [word.strip() for word in _BETWEEN.split(typed) if word.strip()]
    return [SearchedWord(word, in_english(word)) for word in dict.fromkeys(words)]


def in_english(word: str) -> str:
    if not word_meanings.is_cjk(word):
        return word
    english = _meaning(everyday_names.fold(word.strip()).replace(" ", ""))
    if not english:
        raise UnknownWord(word)
    return english


def _meaning(name: str) -> Optional[str]:
    if name in _PLAIN:
        return _PLAIN[name]
    for bare in _BARE:
        if name.startswith(bare) and len(name) > len(bare):
            thing = _meaning(name[len(bare) :])
            return f"exposed {thing}" if thing else None
    if part := word_meanings.in_english(name):
        return part[0]
    thing = word_meanings.without_colour(name)
    colour = (
        COLOUR_WORDS.get(name[: len(name) - len(thing)].rstrip("的の"))
        if thing
        else None
    )
    if colour and thing in _PLAIN:
        return f"{colour[0]} {_PLAIN[thing]}"
    if tags := word_meanings.exact(name):
        surest = max(tags, key=lambda tag: tags[tag])
        return surest.split("_(")[0].replace("_", " ")
    meaning = _meaning(thing) if colour else None
    return f"{colour[0]} {meaning}" if colour and meaning else None
