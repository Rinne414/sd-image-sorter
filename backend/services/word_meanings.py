"""What a typed word may mean: the tags it can stand for, and how surely.

========  =====================================================================
1.0       the word is what the tag is called (or a name in the user's own file)
0.95      another everyday word for it
0.9       another everyday English word for it
0.8       a name in the large bundled table, or an ordinary word that is also the
          name of a series or of somebody (日常)
lower     only part of the word is known, or it is part of a longer name
========  =====================================================================

A run of Chinese or Japanese without spaces is cut into the longest names known
(``cut``): 下雨天撑伞的女孩 has 下雨天, 撑伞 and 女孩, with 的 left over. A colour with
a thing is a name as well (红色的发箍; 红色衣服 is any piece of it in red), and so are the
other forms of a Japanese verb (目を閉じた for 目を閉じる). What series and characters are called is kept apart from
what things are called: 日常 and 兔子洞 are series too, and mostly not meant.

The names come from ``everyday_names`` and ``tag_suggest_service``, the English
ones also from the other spellings Danbooru keeps for a tag. The index over them
is built on first use and again when those tables are loaded again.
"""

from __future__ import annotations

import re
import threading
from functools import cached_property, lru_cache
from operator import is_
from typing import (
    Any,
    Callable,
    Collection,
    Dict,
    FrozenSet,
    Iterable,
    List,
    NamedTuple,
    Optional,
    Set,
    Tuple,
    Union,
)

from services import everyday_names, tag_suggest_service
from services.english_endings import Endings
from services.typed_word_lists import (
    ARTICLES,
    COLOUR_WORDS,
    COLOURED_WORDS,
    COLOURS,
    JOINERS,
    KIND_NAMES,
    KIND_OF,
    KINDS_IN_COLOUR,
    NOT_OF_THE_KIND,
    PART_WORDS,
    PIECES,
)

CALLED = 1.0
ALSO_CALLED = 0.95
ALSO_CALLED_ENGLISH = 0.9
IN_THE_TABLE = 0.8

# What a character that belongs to no name costs when a run is cut: 耳环 and 项链 (4 + 4)
# instead of 环项链 (9) with 耳 left over.
_LEFT_OVER = 1.5
# A name that only the large table has, against an everyday one of the same length:
# 双手 and 交叉, not 手交 with 双 and 叉 left over.
_ONLY_IN_THE_TABLE = 0.9
# 着衣 or に物体を…: such a table name is no word in the middle of a run, and neither is
# one of two characters such as 人和 or みの before the end of it.
_NEVER_FIRST = frozenset("着了的过地得和与をはがにでとのもへやっ")
_NEVER_LAST = frozenset("和与とのを")
# 粉红色丝袜 is no 粉 with 红色丝袜.
_INSIDE_A_COLOUR = 3
_LONGEST_COLOUR = max(map(len, COLOUR_WORDS))
_COLOUR_BEGINS = frozenset(word[0] for word in COLOUR_WORDS)
# How many colours with a thing are remembered: a run is cut by trying the same ones often.
_KEPT_COLOURED = 4096

# How a Japanese verb goes on from its last syllable: 持つ -> 持って.
_TE_FORMS = {
    **dict.fromkeys("つう", ("って",)),
    **dict.fromkeys("ぬぶむ", ("んで",)),
    "く": ("いて", "って"),
    "ぐ": ("いで",),
    "す": ("して",),
    "る": ("て", "って"),
}

_LATIN = re.compile(r"[a-z0-9]+")
# The end of "girl's" and "isn't"; kal'tsit has two parts.
_APOSTROPHE = re.compile(r"(?<=\w)['\u2019](?:(?:s|t|re|ll|ve|d|m)\b)?")
_COUNTED = re.compile(r"(\d)([a-z]+)")
# A tag made of signs, a face mostly: >_<, :3, |_|. Not "..." and "!?", which may be
# nothing but the end of a sentence.
_SIGNS = re.compile(r"(?!.*[^\W_]{2})(?=.*[^\w.!?]).+")
_CJK = re.compile("[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]")

_GENERAL = 0
_SERIES_AND_CHARACTERS = (3, 4)
# Not artists, not picture data.
_WITH_OTHER_SPELLINGS = (_GENERAL, *_SERIES_AND_CHARACTERS)
# A general tag used this often is made of real words.
_OFTEN = 100
# A shorter name is hardly ever a whole sentence as well.
_SHORTEST_SENTENCE = 3
# Re:Zero and ラブライブ！サンシャイン！！ hold a mark that parts two things elsewhere.
_MARK_INSIDE = re.compile(
    "(?<=\\w)[,\uff0c\u3001.\u3002;\uff1b:\uff1a!\uff01?\uff1f/\uff0f]+ ?(?=\\w)"
)
_NO_WORD = re.compile(r"[\W_]+")
_KATAKANA_WORD = re.compile("[\u30a1-\u30fa\u30fc]{3,}")
_SHORT_HIRAGANA = re.compile("[\u3041-\u3096\u30fc]{1,3}")
_LONG_HIRAGANA = re.compile("[\u3041-\u3096\u30fc]{4,}")
_PARTICLES = "のとやがをはにでも"
# One word: 赤い服の女の子 is a girl, though 赤い服の女 is what a character is called.
_BOY_OR_GIRL = re.compile("(?<![少美彼])[女男]の[子人]")
_AND = "とや"
# One name can belong to several rows; a single row is kept as a bare number.
_Rows = Union[int, Tuple[int, ...]]


# What a piece of a run without spaces is.
NAME = "name"
SKIPPED = "skipped"
REST = "rest"


class Piece(NamedTuple):
    """A part of a run without spaces: a known name, a word to pass over, or the rest."""

    text: str
    kind: str


def is_cjk(text: str) -> bool:
    """Whether ``text`` holds a Chinese or Japanese character."""
    return bool(_CJK.search(text))


def without_apostrophes(text: str) -> str:
    """ "bird's nest" as "bird  nest"."""
    return _APOSTROPHE.sub(" ", text) if "'" in text or "\u2019" in text else text


class _Index:
    """Every name, folded, and the tags it belongs to."""

    def __init__(
        self,
        blobs: list,
        vocabulary: list,
        everyday: Dict[str, everyday_names.EverydayNames],
    ):
        self._vocabulary = vocabulary
        proper = {
            tag for _, tag, _, code in blobs if code in _SERIES_AND_CHARACTERS
        } & everyday.keys()
        things = {tag: row for tag, row in everyday.items() if tag not in proper}
        self.endings = _endings(vocabulary, things)
        self.blobs = blobs
        self.table = CALLED if tag_suggest_service._ZH_IS_OWN else IN_THE_TABLE
        # What things are called, and what series and characters are.
        self.spoken: Dict[str, Dict[str, float]] = {}
        self.proper: Dict[str, Dict[str, float]] = {}
        # Those of the latter that may mean something else: see ``EverydayNames``.
        self.alone: Dict[str, Set[str]] = {}
        self.if_here: Dict[str, Set[str]] = {}
        # Names of several words, without endings, and the single words, one or many.
        self.english: Dict[str, Dict[str, float]] = {}
        for tag, names in everyday.items():
            self._add_everyday(
                tag, names, self.proper if tag in proper else self.spoken
            )
            counted = _COUNTED.fullmatch(tag)
            if counted:  # 2girls is also typed "2 girls"
                self._add_english(" ".join(counted.groups()), tag, CALLED)
        # "kimetsu no yaiba": the words around a Japanese "no".
        self.titles: Set[str] = set()
        for tag, _count, code, spellings in vocabulary:
            if "_no_" in tag:
                words = self.words(tag)
                self.titles.update(
                    " ".join(words[at - 1 : at + 2])
                    for at, word in enumerate(words)
                    if word == "no" and at
                )
            if code in _WITH_OTHER_SPELLINGS:
                for name in spellings.split(",")[1:]:
                    if len(name) > 2 and name.isascii() and name[0] != "/":
                        self._add_english(name, tag, ALSO_CALLED_ENGLISH)
        self.rows: Dict[str, _Rows] = {}
        for number, names in enumerate(tag_suggest_service.folded_names()):
            for name in names.split(","):
                if name:
                    before = self.rows.get(name)
                    if before is None:
                        self.rows[name] = number
                    else:
                        self.rows[name] = (
                            (*before, number)
                            if isinstance(before, tuple)
                            else (before, number)
                        )
        self._add_verb_forms()
        self.with_marks = _with_marks(everyday)
        for name in (*COLOUR_WORDS, *PART_WORDS):
            self.rows.setdefault(name, ())
        self.longest = max((len(name) for name in self.rows), default=0)
        self._with_a_colour = {
            tag for tag, *_ in vocabulary if tag.split("_", 1)[0] in COLOURS
        }
        self._add_pieces(everyday)
        self._kept_coloured = lru_cache(maxsize=_KEPT_COLOURED)(self._coloured)
        # The words of tags looked at so far: every search goes through all of them.
        self.tag_words: Dict[str, List[str]] = {}
        self.signs: Set[str] = {
            tag
            for tag, _count, code, _ in vocabulary
            if code == _GENERAL and _SIGNS.fullmatch(tag)
        }

    def _add_everyday(
        self,
        tag: str,
        names: everyday_names.EverydayNames,
        called: Dict[str, Dict[str, float]],
    ) -> None:
        fold = everyday_names.fold
        alone, if_here = (set(map(fold, some)) for some in (names.alone, names.if_here))
        for name in names.cjk:
            key = fold(name)
            if key in alone:
                self.alone.setdefault(key, set()).add(tag)
                continue
            if key in if_here:
                self.if_here.setdefault(key, set()).add(tag)
            sure = CALLED if name == names.chinese else ALSO_CALLED
            tags = called.setdefault(key, {})
            tags[tag] = max(sure, tags.get(tag, 0.0))
            if not is_cjk(name):  # OL, SF
                self._add_english(name, tag, sure)
        for name in names.english:
            self._add_english(name, tag, ALSO_CALLED_ENGLISH)
        if tag.replace("_", " ") not in alone:  # "free" does not mean the series Free!
            self._add_english(tag, tag, CALLED)

    def _add_pieces(self, everyday: Dict[str, everyday_names.EverydayNames]) -> None:
        """ "red clothes" and "red outfit": red_dress, red_jacket, ..."""
        for kind in PIECES:
            names = everyday[kind].english if kind in everyday else ()
            for colour in COLOURS:
                for tag in self.pieces(colour, kind):
                    for name in (kind, *names):
                        self._add_english(f"{colour} {name}", tag, CALLED)

    def pieces(self, colour: str, kind: str) -> List[str]:
        """The tags for every piece of ``kind`` in ``colour`` that Danbooru has."""
        tags = (f"{colour}_{piece}" for piece in PIECES.get(kind, ()))
        return [tag for tag in tags if tag in self._with_a_colour]

    def has_colour(self, colour_word: str, kind: str) -> bool:
        """Whether there are tags for ``kind`` in that colour: yes for 粉色 and hair."""
        return any(
            f"{colour}_{kind}" in self._with_a_colour or self.pieces(colour, kind)
            for colour in COLOUR_WORDS.get(colour_word, (colour_word,))
        )

    @cached_property
    def every_word(self) -> FrozenSet[str]:
        """The words of every tag Danbooru has, those of artists and characters too."""
        return frozenset(
            word for tag, *_ in self._vocabulary for word in _LATIN.findall(tag)
        )

    def _tags_in_the_table(self, name: str) -> Iterable[str]:
        rows = self.rows.get(name, ())
        for number in rows if isinstance(rows, tuple) else (rows,):
            yield self.blobs[number][1]

    def is_only_a_sentence(self, name: str, is_here: Callable[[str], bool]) -> bool:
        """ドレスの女の子 is somebody's name, but here it says a girl in a dress: no picture
        has that tag, and everyday words make up all of it."""
        is_doubtful = name in self.alone or name in self.if_here
        if name in self.spoken or (name in self.proper and not is_doubtful):
            return False
        if len(name) < _SHORTEST_SENTENCE and not is_doubtful:
            return False
        if any(map(is_here, self.named(name))):
            return False

        def is_word(text: str) -> bool:
            if text in self.spoken:
                return True
            return is_doubtful and (text in COLOUR_WORDS or text in PART_WORDS)

        # How many everyday words make up the name up to each place; None: none do.
        words: List[Optional[int]] = [0]
        for end in range(1, len(name) + 1):
            made = [
                before + 1
                for start in range(end)
                if (before := words[start]) is not None and is_word(name[start:end])
            ]
            if words[-1] is not None and name[end - 1] in JOINERS:
                made.append(words[-1])
            words.append(max(made, default=None))
        return (words[-1] or 0) > 1

    def torn_places(self, typed: str) -> Set[int]:
        """Where no name begins or ends: inside 女の子, and inside a katakana word that is not
        made of names alone (ミク is no part of ミクロ, but one of ミクコスプレ)."""
        torn: Set[int] = set()
        for found in _KATAKANA_WORD.finditer(typed):
            word, size = found.group(), len(found.group())
            ahead, back = {0}, {size}
            for start in range(size - 1):
                if start in ahead:
                    ends = range(start + 2, min(size, start + self.longest) + 1)
                    ahead.update(end for end in ends if word[start:end] in self.rows)
            for end in range(size, 1, -1):
                if end in back:
                    starts = range(max(0, end - self.longest), end - 1)
                    back.update(at for at in starts if word[at:end] in self.rows)
            whole = ahead & back
            torn.update(found.start() + p for p in range(1, size) if p not in whole)
        for found in _BOY_OR_GIRL.finditer(typed):
            torn.update((found.start() + 1, found.start() + 2))
        return torn

    def worth(
        self,
        name: str,
        before: str,
        behind: str,
        is_here: Callable[[str], bool],
    ) -> float:
        """How well ``name`` fills its place in a run without spaces; 0 when it is no name.

        ``before`` and ``behind`` are the characters beside it, "" where the run ends.
        """
        size = len(name)
        if name in self.spoken:
            return size * size
        if size == 1:
            return 0
        if name in COLOUR_WORDS or name in PART_WORDS:
            return size * size
        if self._is_somebody(name, before, behind, is_here):
            return size * size
        if self._is_in_the_table(name):
            is_torn = bool(before) and name[0] in _NEVER_FIRST
            is_torn = is_torn or (bool(behind) and size == 2 and name[1] in _NEVER_LAST)
            # ピンクのハイヒール speaks of high heels, not of the glasses called ピンクの.
            is_torn = is_torn or (name[-1] == "の" and name[:-1] in COLOUR_WORDS)
            if is_torn or self.is_only_a_sentence(name, is_here):
                return 0
            return size * size * _ONLY_IN_THE_TABLE
        if name in self.alone and _LONG_HIRAGANA.fullmatch(name):
            # なでしこの花畑: not her, but a word, no grammar to pass over.
            return size * size * _ONLY_IN_THE_TABLE
        if self.in_colour(name):
            # Hardly more than the two words by themselves: 黑白的伞 is no 白的伞.
            colour, thing = next(iter(_colour_and_thing(name)))
            return len(colour) ** 2 + len(thing) ** 2 + 1
        return 0

    def _is_somebody(
        self,
        name: str,
        before: str,
        behind: str,
        is_here: Callable[[str], bool],
    ) -> bool:
        """Whether a series or a character is meant by ``name`` within a run."""
        tags = self.proper.get(name)
        if not tags or (name in self.if_here and not any(map(is_here, tags))):
            return False
        # なのは is somebody in なのはのコスプレ and grammar in 好きなのは猫.
        is_like_grammar = _SHORT_HIRAGANA.fullmatch(name)
        return not is_like_grammar or (before in _AND and behind in _PARTICLES)

    def _is_in_the_table(self, name: str) -> bool:
        """Whether the large table has ``name`` for more than those ``_is_somebody`` judges."""
        if name not in self.rows:
            return False
        judged = {*self.proper.get(name, ()), *self.alone.get(name, ())}
        return not judged or any(
            tag not in judged for tag in self._tags_in_the_table(name)
        )

    def _add_verb_forms(self) -> None:
        for name, rows in list(self.rows.items()):
            if name in self.proper or name in self.alone:
                continue
            if name.endswith("を着る"):
                continue  # to get dressed: 服を着た少女 has done it and wears them
            numbers = rows if isinstance(rows, tuple) else (rows,)
            if all(self.blobs[n][3] in _SERIES_AND_CHARACTERS for n in numbers):
                continue  # れる is somebody: 描かれてない does not speak of them
            for form in _verb_forms(name):
                if form not in self.rows:
                    self.rows[form] = rows
                    if name in self.spoken:
                        self.spoken[form] = self.spoken[name]

    def in_colour(self, name: str) -> Dict[str, float]:
        """红色的发箍: the tags of the thing in that colour, {} for any other name."""
        return self._kept_coloured(name) if name[:1] in _COLOUR_BEGINS else {}

    def _coloured(self, name: str) -> Dict[str, float]:
        for colour_word, thing in _colour_and_thing(name):
            things = self.named(thing, has_company=True)
            for words in (PART_WORDS, COLOURED_WORDS):
                if thing in words:
                    things[words[thing]] = CALLED
            found: Dict[str, float] = {}
            for colour in COLOUR_WORDS[colour_word]:
                for tag, sure in things.items():
                    whole = f"{colour}_{tag}"
                    tags = self.called(whole)
                    if whole in self._with_a_colour:
                        tags = {**tags, whole: CALLED}
                    tags = {**tags, **dict.fromkeys(self.pieces(colour, tag), CALLED)}
                    for one, as_sure in tags.items():
                        found[one] = max(sure * as_sure, found.get(one, 0.0))
            if found:
                return found
        return {}

    def words(self, text: str) -> List[str]:
        """The Latin words and numbers of ``text``, each without its ending."""
        stem = self.endings.stem
        found = _LATIN.findall(without_apostrophes(text.lower()))
        return [stem(word) for word in found]

    def name(self, text: str) -> List[str]:
        """The same without "a", "the" and "her", unless there is nothing else."""
        text = without_apostrophes(text.lower())
        found = _LATIN.findall(text)
        stem = self.endings.stem
        return [stem(word) for word in found if word not in ARTICLES] or [
            stem(word) for word in found
        ]

    def _add_english(self, name: str, tag: str, sure: float) -> None:
        words = self.name(name)
        if words:
            key = " ".join(words) if len(words) > 1 else self.one(name)
            tags = self.english.setdefault(key, {})
            tags[tag] = max(sure, tags.get(tag, 0.0))

    def one(self, name: str) -> str:
        """The only word of ``name``, singular."""
        words = _LATIN.findall(without_apostrophes(name.lower()))
        word = next((word for word in words if word not in ARTICLES), words[-1])
        return self.endings.singular(word)

    def called(self, name: str) -> Dict[str, float]:
        """The tags with this English name; "handing" is no other way to say "hand"."""
        words = self.name(name)
        if len(words) != 1:
            return self.english.get(" ".join(words), {})
        return self.english.get(self.one(name)) or self.english.get(words[0], {})

    def exact(self, word: str, has_company: bool = False) -> Dict[str, float]:
        named = self.named(word, has_company)
        if named and not self.is_of_pieces(word):
            return named
        return {**self.in_colour(word), **named}

    def is_of_pieces(self, name: str) -> bool:
        """黒い服 is more than the black shirt that is called so."""
        return name[:1] in _COLOUR_BEGINS and any(
            not PIECES.keys().isdisjoint(self.spoken.get(thing, ()))
            for _colour, thing in _colour_and_thing(name)
        )

    def named(self, word: str, has_company: bool = False) -> Dict[str, float]:
        """The tags with this very name (``has_company``: see ``exact`` below)."""
        found = dict.fromkeys(self._tags_in_the_table(word), self.table)
        for called in (self.spoken, self.proper):
            for tag, sure in called.get(word, {}).items():
                found[tag] = max(sure, found.get(tag, 0.0))
        if has_company:
            for tag in self.alone.get(word, ()):
                found.pop(tag, None)
        return found


def _colour_and_thing(name: str) -> Iterable[Tuple[str, str]]:
    """The ways to read ``name`` as a colour and what has it, the longest colour first."""
    for size in range(min(_LONGEST_COLOUR, len(name) - 1), 0, -1):
        thing = name[size:]
        thing = thing[1:] if thing[0] in "的の" else thing
        if thing and name[:size] in COLOUR_WORDS:
            yield name[:size], thing


def _with_marks(everyday: Dict[str, everyday_names.EverydayNames]) -> Dict[str, str]:
    """Names that hold a mark which parts two things elsewhere, and the same without it.

    The longest first: "love live! sunshine!!" before "love live!".
    """
    found: Dict[str, str] = {}
    for tag, names in everyday.items():
        for name in (tag.split("_(")[0].replace("_", " "), *names.cjk, *names.english):
            folded = everyday_names.fold(name)
            if _MARK_INSIDE.search(folded):
                between = "" if is_cjk(folded) else " "
                plain = _NO_WORD.sub(between, folded).strip()
                found[folded.rstrip("!\uff01?\uff1f.\u3002")] = plain
                found[_MARK_INSIDE.sub(lambda mark: mark.group().strip(), folded)] = (
                    plain
                )
    return dict(sorted(found.items(), key=lambda pair: -len(pair[0])))


def _verb_forms(name: str) -> List[str]:
    """持つ, 持って or 持っている as 持って, 持った, 持っている and 持ってる."""
    if len(name) < 2 or not "ぁ" <= name[-1] <= "ん":
        return []
    if name.endswith(("ている", "でいる")):
        connecting = [name[:-2]]
    elif name.endswith("する"):
        connecting = [f"{name[:-2]}して"]
    elif name[-1] in "てで":
        connecting = [name]
    elif name[-1] in "ただ":
        connecting = [name[:-1] + ("て" if name[-1] == "た" else "で")]
    else:
        connecting = [name[:-1] + ending for ending in _TE_FORMS.get(name[-1], ())]
    return [
        form
        for te in connecting
        for form in (
            te,
            te[:-1] + ("た" if te[-1] == "て" else "だ"),
            te + "いる",
            te + "る",
        )
    ]


def _endings(
    vocabulary: list, everyday: Dict[str, everyday_names.EverydayNames]
) -> Endings:
    """English endings, judged by the words of the tags and of their everyday names."""
    tags = [
        *(
            t
            for t, count, code, _ in vocabulary
            if code == _GENERAL and count >= _OFTEN
        ),
        *everyday,
    ]
    names = (name.lower() for row in everyday.values() for name in row.english)
    return Endings(
        (word for name in (*tags, *names) for word in _LATIN.findall(name)),
        [tag for tag in tags if _LATIN.fullmatch(tag)],
    )


_LOCK = threading.Lock()
_INDEX: Optional[_Index] = None
# The tables the index was built from: it is built again when they are loaded again.
_BUILT_FROM: Tuple[Any, ...] = ()


def _index() -> _Index:
    global _INDEX, _BUILT_FROM
    tag_suggest_service._ensure_loaded()
    tables = (
        tag_suggest_service._ZH_BLOBS,
        tag_suggest_service._VOCAB,
        everyday_names.rows(),
    )

    def built() -> Optional[_Index]:
        return _INDEX if all(map(is_, _BUILT_FROM, tables)) else None

    index = built()
    if index is None:
        with _LOCK:
            index = built()
            if index is None:
                blobs, vocabulary, everyday = tables
                index = _INDEX = _Index(blobs or [], vocabulary or [], everyday)
                _BUILT_FROM = tables
    return index


def prepare() -> None:
    """Load the tables now, so that the next question does not wait some seconds for them."""
    _index()


def latin_words(text: str) -> List[str]:
    """The Latin words and numbers of ``text``, each without its ending."""
    return _index().words(text)


def name_words(text: str) -> List[str]:
    """The words of a name: ``latin_words`` without "a", "the" and "her"."""
    return _index().name(text)


def tag_words(tag: str) -> List[str]:
    """``name_words`` of a tag, kept for the next search."""
    index = _index()
    words = index.tag_words.get(tag)
    if words is None:
        words = index.tag_words[tag] = index.name(tag)
    return words


def in_this_form(word: str, tags: Iterable[str]) -> List[str]:
    """Those of ``tags`` that hold ``word`` itself, one or many: cross, not crossed_arms.

    All of them when ``word`` is no tag by itself: "stands" also means standing.
    """
    tags = list(tags)
    endings = _index().endings
    if not endings.is_thing(word):
        return tags
    form = endings.singular(word)
    return [
        tag for tag in tags if form in map(endings.singular, _LATIN.findall(tag))
    ] or tags


def exact(word: str, has_company: bool = False) -> Dict[str, float]:
    """Tags one of whose Chinese or Japanese names is exactly ``word``, most used first.

    ``has_company``: other things stand beside it in the same run, so that an ordinary
    word means what it says: the 日常 of 日常服装 is no series.
    """
    return _index().exact(everyday_names.fold(word.strip()), has_company)


def is_several_pieces(word: str) -> bool:
    """Whether ``word`` is 红色衣服 or 红衣: every red dress, red jacket, ..., no single tag.
    白衣 is a lab coat, which has one."""
    index = _index()
    name = everyday_names.fold(word.strip())
    return (
        index.is_of_pieces(name)
        or not index.named(name)
        and any(
            COLOURED_WORDS.get(thing) in PIECES
            for _colour, thing in _colour_and_thing(name)
        )
    )


def of_its_kind(colour: str, thing: str) -> str:
    """What the colour of ``thing`` is looked for by when only its kind has tags in colours:
    粉色头发 for 粉色 and 双马尾, "red footwear" for "red" and "high heels". "" for others."""
    index = _index()
    name = everyday_names.fold(thing.strip())
    in_chinese = is_cjk(name)
    tags = index.exact(name, has_company=True) if in_chinese else index.called(name)
    surest = max(tags.values(), default=0.0)
    # Only by what it is called first of all: "robot" is another name for mechanical_hands.
    for tag in (tag for tag, sure in tags.items() if sure == surest):
        kind = _kind_in_colour(tag)
        if not kind or not index.has_colour(colour, kind):
            continue
        if not in_chinese:
            return f"{colour} {kind}"
        row = everyday_names.rows().get(kind)
        called = KIND_NAMES.get(kind) or (row.chinese if row else "")
        if called and index.exact(colour + called):
            return colour + called
    return ""


def _kind_in_colour(tag: str) -> str:
    """footwear for high_heels, hat for sun_hat, "" for robot and body_hair."""
    *before, last = tag.split("_")
    kind = KIND_OF.get(tag) or KIND_OF.get(last) or last
    is_one = kind in KINDS_IN_COLOUR and NOT_OF_THE_KIND.isdisjoint(before)
    return kind if is_one else ""


def without_colour(name: str) -> str:
    """头发 for 粉红色头发 and 服 for 赤い服; "" for a name that does not begin with a colour."""
    return next((thing for _colour, thing in _colour_and_thing(name)), "")


def is_thing(word: str) -> bool:
    """Whether the English ``word`` says something by itself: dusk and texas, not furina."""
    return _index().endings.is_thing(word)


def singular(word: str) -> str:
    """The English ``word`` without the ending of a plural, and with any other."""
    return _index().endings.singular(word)


def is_word(word: str) -> bool:
    """Whether some tag has the English ``word``, in this form or another: it is not mistyped."""
    index = _index()
    forms = (word, index.endings.singular(word), index.endings.stem(word))
    return any(form in index.every_word for form in forms)


def is_somebody(word: str) -> bool:
    """Whether ``word`` is what a series or a character is called, whatever else it says."""
    index = _index()
    return word in index.proper or word in index.alone


def without_marks(text: str) -> str:
    """ "Re:Zero" as "re zero": the marks inside a name part nothing."""
    folded = everyday_names.fold(text)
    if len(folded) != len(text) or not _MARK_INSIDE.search(folded):
        return text
    for name, plain in _index().with_marks.items():
        at = folded.find(name)
        while at >= 0:
            end = at + len(name)
            text = text[:at] + plain + text[end:]
            folded = folded[:at] + plain + folded[end:]
            at = folded.find(name, at + len(plain))
    return text


def in_english(word: str) -> Tuple[str, ...]:
    """What a colour or a part of the body is looked for by: blue for 蓝色. () for others."""
    name = everyday_names.fold(word.strip())
    part = PART_WORDS.get(name)
    return (part,) if part else COLOUR_WORDS.get(name, ())


def is_sign(word: str) -> bool:
    """Whether ``word`` is a tag made of signs: >_<, :3."""
    return word.lower() in _index().signs


def partly(word: str, is_known: bool = False) -> Dict[str, float]:
    """Tags with a name inside ``word``, or whose name ends with it; the closer, the surer.

    ``is_known``: a list has the word, only the library has no picture of it. Then nothing
    but its more general name helps, the one at its end: 连衣裙 for 白色连衣裙, but no 拿着
    for 拿着剑, and no 男孩子 for 孩子.
    """
    index = _index()
    typed = everyday_names.fold(word.strip())
    size = len(typed)
    found: Dict[str, float] = {}
    if size < 2:
        return found

    def add(name: str, share: float) -> None:
        for tag, sure in index.exact(name, has_company=True).items():
            found[tag] = max(share * sure, found.get(tag, 0.0))

    torn = index.torn_places(typed)
    for start in range(size - 1):
        for end in range(start + 2, min(size, start + index.longest) + 1):
            if is_known and end < size:
                continue
            name = typed[start:end]
            is_torn = start in torn or end in torn
            if name in index.rows and (name in index.spoken or not is_torn):
                add(name, 0.55 * (end - start) / size + 0.15)
    if is_known:
        return found
    # 雨伞 for 伞, but no 黑丝带 for 黑丝: what it is stands at the end. Never by the large
    # table, whose longer names say more than the word: 巨乳小学生 is no 学生.
    for name in index.spoken:
        if name.endswith(typed):
            add(name, 0.6 * size / len(name) + 0.15)
    return found


def english(name: str) -> Dict[str, float]:
    """Tags that these Latin words are a name of, all together."""
    return dict(_index().called(name))


def is_title(words: List[str]) -> bool:
    """Whether these three words stand in a Japanese title or name: shingeki no kyojin."""
    return " ".join(words) in _index().titles


def _always(_tag: str) -> bool:
    return True


def _inside_colours(typed: str) -> Set[int]:
    """The places within a colour of several characters: the 红 of 粉红."""
    return {
        place
        for start, character in enumerate(typed)
        if character in _COLOUR_BEGINS
        for size in range(2, _LONGEST_COLOUR + 1)
        if typed[start : start + size] in COLOUR_WORDS
        for place in range(start + 1, start + size)
    }


def cut(
    run: str,
    skipped: Collection[str] = (),
    is_here: Callable[[str], bool] = _always,
) -> List[Piece]:
    """A run of Chinese or Japanese as the names that cover most of it, and the rest.

    Longer names count for more: the square of their length. A single character is
    taken only when it is an everyday word by itself (伞, 猫), never from the large
    table. ``skipped`` are words that count like a name here but are none (一张, 没有).
    ``is_here`` says whether the library has a tag (see ``is_only_a_sentence``).
    """
    index = _index()
    typed = everyday_names.fold(run)
    # Never inside a Latin word: NSFW does not hold "sf".
    inside = {match.end() for match in re.finditer(r"[a-z0-9](?=[a-z0-9])", typed)}
    in_colours = _inside_colours(typed)
    torn = index.torn_places(typed)
    longest = max(index.longest, max(map(len, skipped), default=0))
    # Per position: the best value so far and the size of the name that ends there (0: none).
    best: List[Tuple[float, int]] = [(0, 0)]
    for end in range(1, len(typed) + 1):
        value, taken = best[end - 1][0] - _LEFT_OVER, 0
        for size in range(1, min(longest, end) + 1):
            start = end - size
            if end in inside or start in inside:
                continue
            name = typed[start:end]
            if name in skipped:
                worth = float(size * size)
            elif (start in torn or end in torn) and name not in index.spoken:
                continue
            else:
                before, behind = typed[max(0, start - 1) : start], typed[end : end + 1]
                worth = index.worth(name, before, behind, is_here)
                if start in in_colours:
                    worth -= _INSIDE_A_COLOUR
            # On a tie the longer last name: 无 眼镜, not 无眼 镜.
            if worth > 0 and best[start][0] + worth >= value:
                value, taken = best[start][0] + worth, size
        best.append((value, taken))
    pieces: List[Piece] = []
    end = len(typed)
    while end:
        size = best[end][1]
        if size:
            name = typed[end - size : end]
            pieces.append(Piece(name, SKIPPED if name in skipped else NAME))
        elif pieces and pieces[-1].kind == REST:
            pieces[-1] = Piece(typed[end - 1] + pieces[-1].text, REST)
        else:
            pieces.append(Piece(typed[end - 1], REST))
        end -= size or 1
    return pieces[::-1]


def knows(word: str, is_here: Callable[[str], bool] = _always) -> bool:
    """Whether ``word`` is a whole name in one of the lists (``is_here``: see ``cut``)."""
    index = _index()
    name = everyday_names.fold(word.strip())
    if name not in index.rows:
        return bool(index.in_colour(name))
    return not index.is_only_a_sentence(name, is_here)
