"""The pictures closest to a few typed words, best first.

The Gallery's own search is exact: a word read as a tag must be there, and any
other text must stand in the prompt as typed. "girl reading under a tree" or
下雨天撑伞的女孩 therefore finds nothing, although the library has such pictures.
This ranks them instead. It needs no model and no index of its own; with the
optional model that looks at the pictures (``services.sight``) it also finds
what nobody tagged or described.

``typed_words`` takes the search apart into the things it asks for. Each gives a
picture between 0 and 1 for how surely the picture has it:

* through its tags: what the tag is called in Chinese, Japanese or English
  (``word_meanings``), times how sure the tagger was. The name of a series stands
  for its characters too, and a character for every costume (``library_cast``);
* through its prompt, where the word stands in it by itself (0.75).

A thing that few pictures have counts for more than one that most have, and the
pictures that have everything come before the others. A thing that no picture has
is named in the answer and otherwise left out of the count, or the nearest thing
that is there stands in for it: 和服 for 红色和服, umbrella for "umbrela". That is
said too, and such a picture is close, not what was asked for. Pictures that have
something the search asks not to have ("without glasses") do not come at all.

Looking orders the pictures together with the words, twice as strong as they are
(measured on 620 searches over 2,863 pictures: the right one first in 73 instead
of 56 of 100). It never makes a picture complete, and a picture with none of the
words comes only when it looks far more like them than the library does.
"""

from __future__ import annotations

import math
import re
import sqlite3
from collections import defaultdict
from typing import (
    Callable,
    Dict,
    Iterable,
    List,
    NamedTuple,
    Optional,
    Sequence,
    Set,
    Tuple,
    TypeVar,
)

import numpy as np

import clip_multilingual
import danbooru_catalog
import database as db
from db_helpers import escape_like_pattern, normalize_prompt_token
from db_search_index import MIN_TRIGRAM_CHARS, SearchPlan, fts_phrase
from library_context import current_library_sql
from services import english_endings, everyday_names, typed_words, word_meanings
from services import typed_word_lists as lists
from services.library_cast import Cast
from services.sight import above_average
from services.typed_words import TypedWord

IN_PROMPT = 0.75
BEGINS_WITH = 0.6
# "light blue hair" for the words "blue hair", and ink_tank_(splatoon) for "ink tank".
A_KIND_OF = 0.8
# vision_(genshin_impact) for "genshin impact".
HAS_TO_DO_WITH = 0.75
# Somebody from a series that was asked for, or the character asked for in a costume.
ONE_OF_THEM = 0.95
# "hu tao" for hu_tao_(genshin_impact), and "dusk", which is a time of day before it is
# somebody of that name: too little to count as having the word.
CALLED_SO = 0.95
NAMESAKE = 0.45
# What "umbrela" probably means: too little to count as having the word.
A_GUESS = 0.45
# Whoever is on a picture the tagger counts: 1girl, 2girls, ... Prompts say it in words as well.
COUNTED = tuple(
    (f"1{who}", *(f"{number}{who}s" for number in ("2", "3", "4", "5", "6+")))
    for who in ("girl", "boy", "other")
)
SEVERAL = ("multiple_girls", "multiple_boys", "multiple_others")
ALONE = "solo"
CROWD = "crowd"
SOMEBODY = (
    *(tag for tags in zip(*COUNTED) for tag in tags),
    *SEVERAL,
    ALONE,
    "people",
    CROWD,
)
# In a prompt somebody is also called so; the tags above stand in it as they are.
SOMEBODY_SAID = tuple(
    "girl boy woman man people lady guy female male she her his".split()
)
NOBODY_SAID = ("no humans", "no people", "nobody", "no one")
# From this much on, a picture counts as having the word.
HAS_THE_WORD = 0.5
# Below this many letters, "begins with" would match nearly anything.
MIN_BEGINNING = 4
# Below this many, one letter more or less makes too many other words.
MIN_MISTYPED = 5
# Enough for a pasted prompt; every further word takes time and says little.
MAX_WORDS = 60
# "no hat" is read as its tag only when the library uses that tag in earnest: at
# least one picture has it for this many that have a hat.
SELDOM = 10
SHOWN_TAGS = 4
# How many tags of a Chinese or Japanese word are looked for in the prompts too.
TAGS_IN_PROMPTS = 8
# How many pictures with only some of the words are worth looking through.
PARTLY = 500
# How much looking counts beside the words.
SIGHT_COUNTS = 2.0
# So far above the library's average (in standard deviations) a picture shows what was
# asked for, whatever its tags say: about 1 picture in 100.
SHOWS_IT = 2.5
_SQL_CHUNK = 400

# A text -> picture: how much more than the library's average it looks like it.
Look = Callable[[str], Optional[Dict[int, float]]]
# Picture -> how plainly nobody is on it, 0 to 1; below 0 somebody is.
Nobody = Callable[[], Optional[Dict[int, float]]]

_ANGLED = re.compile(r"<[^<>]*>")
_Key = TypeVar("_Key")


class ReadWord(NamedTuple):
    """How one word was understood: the library's tags for it and its pictures."""

    typed: str
    tags: List[str]
    pictures: int
    known: bool  # False: a Chinese or Japanese word that no list and no prompt has
    without: bool = False
    nearest: bool = False  # nothing is called that: ``tags`` are the nearest there are
    either: bool = False  # an "or": this one or the one before is enough


class _Meant(NamedTuple):
    """What a word may mean here: tags and pictures, each with how surely."""

    tags: Dict[str, float]
    said: Dict[int, float]  # pictures whose prompt says it
    known: bool = True
    nearest: bool = False


class _Asked(NamedTuple):
    """One thing the search asks for, with what every picture has to do with it."""

    read: ReadWord
    scores: Dict[int, float]  # how surely a picture has it
    unwanted: Set[int]  # pictures that must not come
    counts: bool = True  # whether a picture without it is incomplete


class Closest(NamedTuple):
    ids: List[int]
    complete: int  # how many of ``ids``, counted from the first, have every word found
    words: List[ReadWord]
    left_out: int = 0  # how many words after the first MAX_WORDS were not looked at
    looked: bool = False  # whether looking at the pictures took part


def _chunks(values: Sequence[str]) -> Iterable[Sequence[str]]:
    for start in range(0, len(values), _SQL_CHUNK):
        yield values[start : start + _SQL_CHUNK]


class _Library:
    """What the open database knows about words: its tags and its prompt words."""

    def __init__(self, conn: sqlite3.Connection):
        self._conn = conn
        self.size = int(conn.execute("SELECT COUNT(*) FROM images").fetchone()[0])
        self._has_vocabulary = SearchPlan(conn).has_text_index
        # Tag -> the ways this library writes it (cat_ears, "cat ears").
        self.spellings: Dict[str, List[str]] = defaultdict(list)
        # Step from one distinct tag to the next in the index: reading every
        # row for DISTINCT takes ten times as long.
        for (tag,) in conn.execute(
            """
            WITH RECURSIVE each_tag(tag) AS (
                SELECT MIN(tag) FROM tags
                UNION ALL
                SELECT (SELECT MIN(t.tag) FROM tags t WHERE t.tag > each_tag.tag)
                FROM each_tag WHERE each_tag.tag IS NOT NULL
            )
            SELECT tag FROM each_tag WHERE tag IS NOT NULL
            """
        ):
            self.spellings[str(tag).strip().lower().replace(" ", "_")].append(str(tag))
        # Tag -> its words, and word -> the tags that have it.
        self._words: Dict[str, List[str]] = {}
        self._with_word: Dict[str, List[str]] = defaultdict(list)
        self._cast = Cast(self.spellings)

    def pictures(self) -> List[int]:
        """Every picture of the library that is open."""
        where, library = current_library_sql()
        rows = self._conn.execute(f"SELECT id FROM images WHERE {where}", library)
        return [row[0] for row in rows]

    def is_phrase(self, stems: Sequence[str]) -> bool:
        """Whether these words are one name: a tag here, or another name for one, or an everyday tag."""
        words = list(stems)
        for tag, own in self.tags_with_word(stems[0]).items():
            if own == words or _without_bracket(tag) == words:
                return True
        return any(
            self.has(tag) or sure == word_meanings.CALLED
            for tag, sure in word_meanings.english(" ".join(stems)).items()
        )

    def has(self, tag: str) -> bool:
        """Whether a picture has ``tag``, or a character of the series ``tag``."""
        return tag in self.spellings or bool(self._cast.of(tag))

    def with_cast(self, sure: Dict[str, float]) -> Dict[str, float]:
        """``sure`` with the characters of each series and the costumes of each character."""
        found = dict(sure)
        for tag, value in sure.items():
            for one in self._cast.of(tag):
                found[one] = max(value * ONE_OF_THEM, found.get(one, 0.0))
        return found

    def by_tags(self, sure: Dict[str, float]) -> Dict[int, float]:
        """Picture -> how surely it has one of these tags (the surest counts)."""
        rows = [
            (name, value)
            for tag, value in sure.items()
            for name in self.spellings.get(tag, ())
        ]
        scores: Dict[int, float] = {}
        for start in range(0, len(rows), _SQL_CHUNK):
            part = rows[start : start + _SQL_CHUNK]
            values = ",".join("(?,?)" for _ in part)
            # From some hundred tags on, SQLite would rather build an index of its own
            # than use the one there is: three seconds instead of twenty milliseconds.
            found = self._conn.execute(
                f"""
                WITH meant(tag, sure) AS (VALUES {values})
                SELECT t.image_id,
                       MAX(m.sure * (0.6 + 0.4 * MIN(1.0, MAX(0.0, COALESCE(t.confidence, 1.0)))))
                FROM meant m
                CROSS JOIN tags t INDEXED BY idx_tags_tag_image ON t.tag = m.tag
                GROUP BY t.image_id
                """,
                [value for row in part for value in row],
            )
            for image_id, score in found:
                if score > scores.get(image_id, 0.0):
                    scores[image_id] = score
        return scores

    def pictures_with(self, tags: Sequence[str]) -> Dict[str, int]:
        """How many pictures have each of these tags."""
        many: Dict[str, int] = defaultdict(int)
        written = {name: tag for tag in tags for name in self.spellings.get(tag, ())}
        for part in _chunks(list(written)):
            marks = ",".join("?" for _ in part)
            for name, count in self._conn.execute(
                f"SELECT tag, COUNT(*) FROM tags WHERE tag IN ({marks}) GROUP BY tag",
                part,
            ):
                many[written[name]] += int(count)
        return many

    def tags_with_word(
        self, word: str, *, begins: bool = False
    ) -> Dict[str, List[str]]:
        """Library tags one of whose words is (or begins with) ``word`` -> their words."""
        if not self._words:
            for tag in self.spellings:
                self._words[tag] = word_meanings.tag_words(tag)
                for own in dict.fromkeys(self._words[tag]):
                    self._with_word[own].append(tag)
        if begins:
            tags = [
                t
                for w in self._with_word
                if w.startswith(word)
                for t in self._with_word[w]
            ]
        else:
            tags = self._with_word.get(word, [])
        return {tag: self._words[tag] for tag in tags}

    def mistyped(self, typed: str, stem: str) -> str:
        """The word of this library that is one slip of the keys away from ``typed``; "": none."""
        pictures: Dict[str, int] = {}
        for form in (typed, stem):
            for word in english_endings.slips(form):
                # Hardly anybody misses the first letter, and names of somebody may be
                # like any other word: serene is no Serena.
                if word[:1] == typed[0] and word in self._with_word:
                    tags = [t for t in self._with_word[word] if not _is_a_name(t)]
                    if tags:
                        pictures[word] = sum(self.pictures_with(tags).values())
        return max(pictures, key=lambda word: (pictures[word], word), default="")

    def by_prompt(self, word: str, *, begins: bool = False) -> Set[int]:
        """Pictures whose prompt has the word: a Latin one by itself, others anywhere."""
        return self.saying(
            [text for text in self._prompt_texts(word) if _says(text, word, begins)]
        )

    def by_words(self, stems: List[str]) -> Set[int]:
        """Pictures whose prompt has these Latin words right after each other."""
        if len(stems) == 1:
            return self.by_prompt(stems[0])
        longest = max(stems, key=len)
        return self.saying(
            [t for t in self._prompt_texts(longest) if _says_together(t, stems)]
        )

    def saying(self, texts: Sequence[str]) -> Set[int]:
        """Pictures with one of these texts between two commas of their prompt."""
        found: Set[int] = set()
        for part in _chunks(texts):
            marks = ",".join("?" for _ in part)
            found.update(
                row[0]
                for row in self._conn.execute(
                    f"SELECT image_id FROM image_prompt_tokens WHERE token IN ({marks})",
                    part,
                )
            )
        return found

    def _prompt_texts(self, word: str) -> List[str]:
        """The distinct pieces of prompts that may contain ``word``, however it is written."""
        pieces = [word] if word_meanings.is_cjk(word) else english_endings.written(word)
        if self._has_vocabulary and min(map(len, pieces)) >= MIN_TRIGRAM_CHARS:
            rows = self._conn.execute(
                "SELECT v.token FROM prompt_token_vocab_fts f "
                "JOIN prompt_token_vocab v ON v.id = f.rowid "
                "WHERE prompt_token_vocab_fts MATCH ?",
                [" OR ".join(map(fts_phrase, pieces))],
            )
        else:
            table = (
                "prompt_token_vocab" if self._has_vocabulary else "image_prompt_tokens"
            )
            holds = " OR ".join("token LIKE ? ESCAPE '\\'" for _ in pieces)
            rows = self._conn.execute(
                f"SELECT DISTINCT token FROM {table} WHERE {holds}",
                [f"%{escape_like_pattern(piece)}%" for piece in pieces],
            )
        return [str(row[0]) for row in rows]


def _says(text: str, word: str, begins: bool) -> bool:
    if word_meanings.is_cjk(word):
        return True
    words = word_meanings.latin_words(_ANGLED.sub(" ", text))
    return any(w.startswith(word) for w in words) if begins else word in words


def _says_together(text: str, stems: List[str]) -> bool:
    words = word_meanings.name_words(_ANGLED.sub(" ", text))
    size = len(stems)
    return any(words[at : at + size] == stems for at in range(len(words) - size + 1))


def _surest(*several: Dict[_Key, float]) -> Dict[_Key, float]:
    """All of them in one; of what several have, the surest."""
    found: Dict[_Key, float] = {}
    for one in several:
        for key, sure in one.items():
            if sure > found.get(key, 0.0):
                found[key] = sure
    return found


def _is_a_name(tag: str) -> bool:
    """Whether ``tag`` is a series or a character."""
    return bool(danbooru_catalog.get_character(tag)) or danbooru_catalog.is_series(tag)


def _read_cjk(library: _Library, word: TypedWord) -> _Meant:
    spellings = dict.fromkeys((word.typed, word.compared))
    said = dict.fromkeys(set().union(*map(library.by_prompt, spellings)), IN_PROMPT)
    in_english = word_meanings.in_english(word.compared)
    if in_english:
        read = [_read_latin(library, one) for one in in_english]
        tags = [
            # 橙色 is a colour: no orange_(fruit), and nobody whose name is Red.
            {tag: sure for tag, sure in one.tags.items() if "_(" not in tag}
            for one in read
        ]
        return _Meant(_surest(*tags), _surest(said, *(one.said for one in read)))
    meant = word_meanings.exact(word.compared, word.has_company)
    known = bool(meant)
    said = _surest(said, _said_in_english(library, meant))
    # Never for 没戴眼镜: the tag nearest to it is glasses. Nor for a name: pikachu, 皮卡丘,
    # who is not in the library, has nothing in common with a pickup truck, 皮卡.
    is_clear = word.absent or word.without or word_meanings.is_somebody(word.compared)
    if is_clear or said or any(map(library.has, meant)):
        return _Meant(meant, said, known)
    near = word_meanings.partly(word.compared, is_known=known)
    said = _said_in_english(library, near)
    is_near = bool(said) or any(map(library.has, near))
    return _Meant(_surest(meant, near), said, known or is_near, is_near)


def _said_in_english(library: _Library, meant: Dict[str, float]) -> Dict[int, float]:
    """Pictures whose prompt has the name of one of these tags: "umbrella" for 伞."""
    said: Dict[int, float] = {}
    for tag in sorted(meant, key=lambda t: -meant[t])[:TAGS_IN_PROMPTS]:
        stems = word_meanings.name_words(tag.split("_(")[0])
        if len(stems) == 1 and word_meanings.is_thing(stems[0]):
            # "dusk" in a prompt is nobody from Arknights: all of the tag must be said.
            stems = word_meanings.tag_words(tag)
        if stems:
            pictures = library.by_words(stems)
            said = _surest(said, dict.fromkeys(pictures, IN_PROMPT * meant[tag]))
    return said


def _read_latin(library: _Library, typed: str, guess: float = A_GUESS) -> _Meant:
    """``guess``: how much the word that was probably meant by a mistyped one counts."""
    stems = word_meanings.name_words(typed)
    if not stems:
        return _Meant({}, {})
    meant = word_meanings.english(typed)
    having = library.tags_with_word(stems[0])
    if len(stems) == 1:
        having = {t: having[t] for t in word_meanings.in_this_form(typed, having)}
    called_so = [
        tag
        for tag in having
        if _without_bracket(tag) == stems and danbooru_catalog.get_character(tag)
    ]
    for tag, own in having.items():
        sure = _nearness(tag, own, stems)
        if sure and tag not in called_so:
            meant[tag] = max(sure, meant.get(tag, 0.0))
    said = dict.fromkeys(library.by_words(stems), IN_PROMPT)
    is_thing = any(
        library.has(tag) and not danbooru_catalog.get_character(tag) for tag in meant
    ) or (bool(said) and len(stems) == 1 and word_meanings.is_thing(typed))
    for tag in called_so:
        sure = NAMESAKE if is_thing else CALLED_SO
        meant[tag] = max(sure, meant.get(tag, 0.0))
    here = any(map(library.has, meant))
    if not here and not said and len(stems) == 1 and len(stems[0]) >= MIN_BEGINNING:
        # Nothing has exactly this word: "snowboard" may still find snowboarder.
        # Not its stem: serene is no beginning of Serena.
        beginning = word_meanings.singular(typed)
        begins = library.tags_with_word(beginning, begins=True)
        meant.update(dict.fromkeys(begins, BEGINS_WITH))
        said = dict.fromkeys(library.by_prompt(beginning, begins=True), BEGINS_WITH)
        if not (meant or said or word_meanings.is_word(typed)):
            word = len(typed) >= MIN_MISTYPED and library.mistyped(typed, stems[0])
            if word:
                right = _read_latin(library, word)
                tags = {tag: sure * guess for tag, sure in right.tags.items()}
                prompts = {i: share * guess for i, share in right.said.items()}
                return _Meant(tags, prompts, nearest=True)
    return _Meant(meant, said)


def _nearness(tag: str, own: List[str], stems: List[str]) -> float:
    """How near ``tag``, whose words are ``own``, is to the words ``stems``; 0: not at all."""
    if own == stems:
        return 1.0
    if len(stems) == 1:
        return 0.75 / len(own) + 0.3
    if _without_bracket(tag)[-len(stems) :] == stems:
        return A_KIND_OF
    if own[-len(stems) :] == stems:
        return HAS_TO_DO_WITH if "_(" in tag else A_KIND_OF
    return 0.0


def _without_bracket(tag: str) -> List[str]:
    """The words of hu_tao_(genshin_impact) before the bracket; [] for a tag without one."""
    name, bracket, _ = tag.partition("_(")
    return word_meanings.name_words(name) if bracket else []


def _rarity(library: _Library, pictures: int) -> float:
    return math.log(1 + library.size / (1 + pictures)) if pictures else 0.0


def _read(library: _Library, word: TypedWord) -> Tuple[ReadWord, Dict[int, float]]:
    """How one word is understood, and every picture's share of it."""
    if word.compared in lists.PEOPLE:
        said = _somebody_said(library)
        meant = _Meant(dict.fromkeys(SOMEBODY, 1.0), dict.fromkeys(said, IN_PROMPT))
    elif word_meanings.is_sign(word.compared):
        # As the prompts are kept: "> <" for >_<.
        written = library.saying([normalize_prompt_token(word.compared)])
        meant = _Meant({word.compared: 1.0}, dict.fromkeys(written, IN_PROMPT))
    elif word_meanings.is_cjk(word.compared):
        meant = _read_cjk(library, word)
    else:
        # What must not be there is left out, also when it is mistyped.
        guess = 1.0 if word.without else A_GUESS
        meant = _read_latin(library, word.compared, guess)
    scores = library.by_tags(library.with_cast(meant.tags))
    for image_id, share in meant.said.items():
        if share > scores.get(image_id, 0.0):
            scores[image_id] = share
    read = ReadWord(
        word.typed,
        _shown(library, meant.tags),
        len(scores),
        meant.known or bool(meant.said),
        word.without,
        meant.nearest,
        word.either,
    )
    return read, scores


def _shown(library: _Library, meant: Dict[str, float]) -> List[str]:
    """The surest tags; among equally sure ones the plain one, then the one with most pictures."""
    here = {tag: sure for tag, sure in meant.items() if library.has(tag)}
    surest = max(here.values(), default=0.0)
    tags = [tag for tag in here if here[tag] >= surest * 0.8]
    many = library.pictures_with(tags) if len(tags) > 1 else {}
    tags.sort(key=lambda t: (-here[t], len(re.split("[_-]", t)), -many.get(t, 0)))
    return tags[:SHOWN_TAGS]


def _having(scores: Dict[int, float]) -> Set[int]:
    return {image_id for image_id, share in scores.items() if share >= HAS_THE_WORD}


def _plainly(word: TypedWord) -> TypedWord:
    """没有人 says what 不要人 says: people must not be there."""
    who = everyday_names.fold(word.absent)
    return TypedWord(word.absent, who, without=True) if who in lists.PEOPLE else word


def _somebody_said(library: _Library) -> Set[int]:
    """Pictures whose prompt has somebody in it."""
    counted = library.saying([normalize_prompt_token(tag) for tag in SOMEBODY])
    return counted.union(*(library.by_prompt(who) for who in SOMEBODY_SAID))


def _nobody_there(
    library: _Library, people: Dict[int, float], there: Dict[int, float]
) -> Tuple[Dict[int, float], Set[int]]:
    """Pictures without anybody -> how surely, and those with somebody.

    A prompt may talk of a girl who is not there. So whoever looked is asked
    first: the tagger, then the model (``there``); what the prompt says
    (``people`` has it) counts for the other pictures only.
    """
    empty = library.by_tags({typed_words.NOBODY: 1.0})
    somebody = _having(library.by_tags(dict.fromkeys(SOMEBODY, 1.0))) - empty.keys()
    told = empty.keys() | somebody
    for image_id, plainly in there.items():
        if image_id in told:
            continue
        if plainly < 0:
            somebody.add(image_id)
        else:
            empty[image_id] = HAS_THE_WORD + (1 - HAS_THE_WORD) * plainly
    told = empty.keys() | somebody
    written = library.saying(NOBODY_SAID) - told
    empty.update(dict.fromkeys(written, IN_PROMPT))
    return empty, somebody | (_having(people) - told - written)


def _ask(library: _Library, word: TypedWord, there: Dict[int, float]) -> _Asked:
    """One thing the search asks for, or asks not to have."""
    read, scores = _read(library, word)
    if word.without and word.compared in lists.PEOPLE:
        empty, unwanted = _nobody_there(library, scores, there)
        # "people" says more than the tags that count them.
        return _Asked(read._replace(tags=[]), empty, unwanted, counts=False)
    if word.without:
        return _Asked(read, {}, _having(scores), counts=False)
    if not word.absent:
        return _Asked(read, scores, set())
    absent = TypedWord(word.absent, everyday_names.fold(word.absent), without=True)
    thing, having = _read(library, absent)
    unwanted = _having(having) - _having(scores)
    if len(scores) * SELDOM < len(having):
        # Hardly a picture is tagged so: the others without the thing are meant too.
        return _Asked(thing, scores, unwanted, counts=False)
    return _Asked(read, scores, unwanted)


def _ask_all(
    library: _Library, words: Sequence[TypedWord], there: Dict[int, float]
) -> List[_Asked]:
    """Everything the search asks for, in the order typed."""
    asked = [_ask(library, word, there) for word in words]
    who = {tag for one in asked if one.counts for tag in one.read.tags} & set(SOMEBODY)
    if not who:
        return asked
    # "a girl, nobody else": the picture is not empty, she is the only one on it.
    for at, word in enumerate(words):
        if word.without and word.compared in lists.PEOPLE:
            scores, unwanted = _nobody_else(library, who)
            asked[at] = asked[at]._replace(scores=scores, unwanted=unwanted)
    return asked


def _nobody_else(library: _Library, who: Set[str]) -> Tuple[Dict[int, float], Set[int]]:
    """Pictures with one person alone; those with somebody beside ``who`` (tags), or nobody."""
    others = [CROWD, typed_words.NOBODY]
    for numbers, several in zip(COUNTED, SEVERAL):
        most = max((at for at, tag in enumerate(numbers) if tag in who), default=-1)
        others += numbers[most + 1 :]
        if most < 1 and several not in who:
            others.append(several)
    is_one = len(who) == 1 and who <= {numbers[0] for numbers in COUNTED}
    alone = library.by_tags({ALONE: 1.0}) if is_one else {}
    return alone, _having(library.by_tags(dict.fromkeys(others, 1.0)))


def _parts(library: _Library, words: Sequence[TypedWord]) -> List[Dict[int, float]]:
    """The single words of "blue hair": a picture with only one of them is close, not right."""
    phrases = [
        re.findall(r"[a-z0-9]+", word_meanings.without_apostrophes(word.compared))
        for word in words
        if not word.without and not word_meanings.is_cjk(word.compared)
    ]
    single = {phrase[0] for phrase in phrases if len(phrase) == 1}
    parts = dict.fromkeys(w for phrase in phrases if len(phrase) > 1 for w in phrase)
    return [
        _read(library, TypedWord(part, part))[1]
        for part in parts
        if part not in single
        and not typed_words.is_little(part)
        and part not in lists.ARTICLES
    ]


def _to_look_for(query: str, words: Sequence[TypedWord]) -> str:
    """The words a picture should show, without what must not be on it."""
    if clip_multilingual.needs_multilingual(query) and not word_meanings.is_cjk(query):
        # Korean, Russian, Thai, ...: ``typed_words`` finds no words in it, the model reads it.
        return query
    return " ".join(w.typed for w in words if not w.without and not w.absent)


def _with_sight(
    total: Dict[int, float], seen: Dict[int, float], pictures: Sequence[int]
) -> Dict[int, float]:
    """Words and looking on one scale; a picture not looked at yet counts as an average one."""
    if not pictures:
        return {}
    worded = above_average(np.array([total.get(i, 0.0) for i in pictures]))
    return {
        image_id: by_words + SIGHT_COUNTS * seen.get(image_id, 0.0)
        for image_id, by_words in zip(pictures, worded.tolist())
    }


def rank(
    query: str,
    allowed: Sequence[int],
    *,
    partly: int = PARTLY,
    look: Optional[Look] = None,
    nobody: Optional[Nobody] = None,
) -> Closest:
    """The pictures of ``allowed`` closest to ``query``, best first.

    Every picture that has all the words, then at most ``partly`` that have some
    of them. ``allowed`` comes in the order to keep between equal pictures.
    ``look`` (``services.sight.look``) also takes what the pictures show into account,
    ``nobody`` (``services.sight.nobody``) whether somebody is on them.
    """
    conn = db.get_connection()
    try:
        library = _Library(conn)
        typed = typed_words.split(query, library.is_phrase, library.has)
        words = [_plainly(word) for word in typed[:MAX_WORDS]]
        is_empty_asked = any(w.without and w.compared in lists.PEOPLE for w in words)
        there = (nobody() if nobody and is_empty_asked else None) or {}
        asked = _ask_all(library, words, there)
        parts = _parts(library, words)
        seen = look(_to_look_for(query, words)) if look else None
        pictures = library.pictures() if seen else []
    finally:
        conn.close()
    total: Dict[int, float] = defaultdict(float)
    for scores in [*(one.scores for one in asked), *parts]:
        weight = _rarity(library, len(scores))
        for image_id, share in scores.items():
            total[image_id] += share * weight
    order = _with_sight(total, seen, pictures) if seen else total
    ids, complete = _in_order(asked, allowed, total, seen or {}, order)
    return Closest(
        ids[: complete + partly],
        complete,
        [one.read for one in asked],
        len(typed) - len(words),
        looked=bool(seen or there),
    )


def _needed(asked: Sequence[_Asked]) -> List[Dict[int, float]]:
    """What a picture must have, of everything that some picture has: "hat or glasses" is one thing."""
    choices: List[Dict[int, float]] = []
    before = None
    for one in asked:
        if not one.read.either:
            choices += [one.scores] if one.counts else []
        elif before and before.counts:
            both = choices[-1].keys() | one.scores.keys()
            choices[-1] = {
                i: max(choices[-1].get(i, 0.0), one.scores.get(i, 0.0)) for i in both
            }
        before = one
    return [scores for scores in choices if scores]


def _in_order(
    asked: Sequence[_Asked],
    allowed: Sequence[int],
    total: Dict[int, float],
    seen: Dict[int, float],
    order: Dict[int, float],
) -> Tuple[List[int], int]:
    """The pictures found, best first, and how many of them have every word."""
    needed = _needed(asked)
    has: Dict[int, int] = defaultdict(int)
    for scores in needed:
        for image_id in _having(scores):
            has[image_id] += 1
    wanted = len(needed)
    unwanted = set().union(*(one.unwanted for one in asked))
    # Only "without glasses": every other picture is what was asked for. Without
    # something nobody knows, no picture can be called right.
    anything = not any(one.counts for one in asked) and any(
        one.read.known for one in asked
    )
    found = [
        i
        for i in allowed
        if i not in unwanted
        and (anything or total.get(i) or seen.get(i, 0.0) >= SHOWS_IT)
    ]
    # Stable sort: pictures that score the same keep the order of ``allowed``.
    found.sort(key=lambda i: (has[i] < wanted, -order.get(i, 0.0)))
    # Nobody here wears the red kimono: what is red, and any other kimono, is only close.
    is_match = bool(needed) or anything
    return found, sum(has[i] >= wanted for i in found) if is_match else 0
