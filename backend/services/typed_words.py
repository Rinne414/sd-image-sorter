"""A typed search taken apart into the words that say something about the picture.

"find me a picture of a girl without glasses, looking back" says three things:
girl, no glasses, looking back. ``split`` finds them in Chinese, Japanese and
English, in two steps:

1. The text becomes a row of things and marks (``typed_word_lists``): a thing is
   a word or a known name of several words, a mark is what a "not", "and", "or"
   or "with" does between them. Words that only ask ("find me", 找一张) go.
   Neighbours that are one tag stay together: the search "blue hair, red eyes"
   is not met by red hair and blue eyes. A run of Chinese or Japanese has no
   spaces: ``word_meanings.cut`` cuts it.
2. ``_Sense`` goes through the row once and decides which things must not be
   there. The rules are the same for all three languages.

"no shoes" and 没穿鞋 are tags as well: such a word stays whole and keeps the
thing it is about (``absent``).
"""

from __future__ import annotations

import re
from typing import Callable, Dict, List, NamedTuple, Sequence, Tuple

from services import everyday_names, word_meanings
from services import typed_word_lists as lists
from services.typed_word_lists import (
    AND,
    BREAK,
    LIKE,
    LIST,
    NONE_OF_THEM,
    NOT,
    NOT_BEFORE,
    NOT_EITHER_SIDE,
    OR,
)

_LONGEST_PHRASE = 6
# The tag that "nobody" and 空无一人 are names of: it is about people.
NOBODY = "no_humans"

# What else stands in the row beside the marks.
THING = "thing"
FAINT = "faint"  # a character no list knows, or "someone": told when unwanted or alone
COMMA = "comma"

_NEGATIONS = (NOT, NOT_EITHER_SIDE)
_HAVING = ("with", "has", "have", "having")
_ONLY_FORWARD = ("without", "w/o", "except", "lack", "lacking", "lacks")

_PARTS = re.compile("[^\\s,\uff0c\u3001]+")
_WEIGHT = re.compile(r":\d+(?:\.\d+)?$")
# Unicode leaves these characters without a meaning.
_FIRST_MARK = 0xE000
_CLAUSES = re.compile(
    '[,\uff0c\u3002.;\uff1b:\uff1a!\uff01?\uff1f"\u201c\u201d()\uff08\uff09\\[\\]{}|~\uff5e\u301c\\r\\n]+'
)
# 、 joins the things of a Chinese or Japanese list; elsewhere it is a comma.
_LONE_LIST_COMMA = re.compile("(?<![\u3040-\u9fff])\u3001|\u3001(?![\u3040-\u9fff])")
# LoRA names, weights, and the word that parts a prompt for the image generator.
_NOISE = re.compile(r"<[^<>]*>|(?<=:)\d+(?:\.\d+)?(?=\))|\bBREAK\b")
# Behind the prompt in a text copied from WebUI.
_BEHIND_THE_PROMPT = re.compile(
    r"(?:Negative prompt:|\bSteps: \d+, (?:Sampler|Schedule|CFG|Seed|Size)\b).*",
    re.DOTALL,
)
# -1::hat:: and (hat:-1) push something away.
_PUSHED_AWAY = re.compile(
    r"-\d+(?:\.\d+)?::(.*?)(?:::|$)|\(([^():]+):-\d+(?:\.\d+)?\)", re.DOTALL
)
# "不要：帽子，眼镜" and "exclude: hat, glasses" head a list.
_UNWANTED_LIST = re.compile(
    r"(?:\b(?:without|exclud(?:e|es|ed|ing)|except|avoid|remove|skip|no|not"
    r"|negatives?(?: tags| words)?)|不要|不想要|不含|不包含|没有|沒有|排除|去掉|去除|除外|唔要|除く|(?<![^\W_])NG)"
    r"\s*[:\uff1a]([^.\u3002;\uff1b\r\n]*)",
    re.IGNORECASE,
)
_MINUS = re.compile(
    r"(?<![^\s,\uff0c(\uff08])[-\u2212\u2013!\uff01](?=[^\W_]*[^\W\d_])"
)
_NO_NEGATION = re.compile(
    r"\b(?:not (?:only|just|merely|sure)|nothing but|never ?mind|no (?:way|idea|matter)"
    r"|i (?:don'?t|do not|can'?t|cannot) (?:know|care(?! for)|mind|remember)|can'?t remember)\b",
    re.IGNORECASE,
)
# 除猫外 is 除了猫以外 in short; 除了猫还有狗 asks for both.
_EXCEPT = re.compile("除(?![了咗去开開非外])([^,\uff0c\u3002\\s]{1,12}?)(?:以|之)?外")
_BESIDES = re.compile("除(?:了|咗|开|開)(?=[^,\uff0c\u3002]*[还還也][有要想])")
# "witch but lose the broom", "hide everything that is nsfw", "enough with the hats".
_TAKE_AWAY = re.compile(
    r"(?:^|(?<=[,.;:!?])|\b(?:but|and|please|pls|just|then|now|not?)\b)\s*(?:(?:please|pls|just) )?"
    r"(?:(?:lose|ditch|drop|scrap|hide|ban|forget(?: about)?)(?= (?:the|that|those|these|any|all|every)\w*\b)"
    r"|(?:enough|stop|no more|away) (?:with|of|showing|giving|making)\b)",
    re.IGNORECASE,
)
_SAID_NOT = re.compile(
    r"\b(?:(?:do|does|did)(?: not|n?['\u2019]?t|nt) care for"
    r"|(?:do|does|dos|did|is|are|was|were|has|have|had|wo|ca|could|should|would|must|need|ai)"
    r"n['\u2019]?t|dosent|doesent|cannot|other than|apart from|aside from|instead of|rather than"
    r"|lea(?:ve|ving) out|get(?:ting)? rid of|free of|devoid of"
    r"|(?:any|every)(?:thing|one|body) but|all but"
    r"|(?:nobody|no one|none)(?: of them)?(?: is| are)?"
    r" (?:(?:wear|hold|carry|us)(?:ing|s|es|e)?|carries|ha(?:s|ve|ving)|with)"
    r"|(?<!non )non[- ](?!non\b)|zero(?= (?!two\b)(?:\w+ )?\w+s\b))\b",
    re.IGNORECASE,
)
_NOT_THERE = re.compile(
    r"\bnot (?:there|visible|shown|showing|included|present|needed|wanted|allowed)\b",
    re.IGNORECASE,
)
_NOOO = re.compile(r"\bnoo+\b", re.IGNORECASE)
_NOT_ONE = re.compile(r"\bnot (?:(?:even|a|an|one|single|any) )+", re.IGNORECASE)
_FREE_OF = re.compile(r"\b([^\W\d_]{3,})-free\b", re.IGNORECASE)
# "hat: no" and 眼镜：无 in a list of answers.
_ANSWERED_NO = re.compile(
    r"(?<!\s)\s*(?:[:\uff1a]\s*(?:no|none|没有|沒有|不要|无|無|なし|無し)"
    # "glasses? no thanks" and 眼镜？不要
    r"|[?\uff1f]\s*(?:no(?: thanks| thank you| way| need|pe)?|nah"
    r"|(?:没有|沒有|不要|不用|不需要|免了|唔要|唔使|いらない|要らない|いりません|いらん|不要です|なし|無し)))"
    r"\s*(?:[,.\uff0c\u3002;\uff1b\u3001!\uff01~\uff5e\r\n]+|$)",
    re.IGNORECASE,
)
# "helmet off", not "taking off".
_TAKEN_OFF = re.compile(
    r"\b(?!(?:\w+ing|take|takes|took|taken|show|shows|cut|far|way|turn|turned|day|light|lights) )"
    r"([^\W\d_]{3,}) off(?=\s*(?:[,.;!?]|$))",
    re.IGNORECASE,
)
# Nobody looks for the viewer here.
_AWAY_FROM_US = re.compile(
    r"\b((?:look|fac|turn)(?:ing|ed|s)? away) from (?:the )?(?:viewer|camera|us|me)\b",
    re.IGNORECASE,
)
_SUCH_AS = re.compile(r"\bsuch as\b", re.IGNORECASE)
_AND_SIGN = re.compile(r"(?<=\s)[&+](?=\s)")
# hat/glasses, but not w/o.
_SLASH = re.compile(r"(?<=[^\W\d_]{2})/(?=[^\W\d_]{2})")
_COLOURED = re.compile(
    rf"\b({'|'.join(sorted(lists.COLOURS))})[- ]colou?red\b", re.IGNORECASE
)
# Prepositions of several words, whose nouns would read as something else (girl on top).
_LONG_JOINERS = re.compile(
    r"\b(?:on top of|in front of|next to(?! each other)|close to|because of"
    r"|(?:inside|outside)(?: of)?(?= (?:an?|the|his|her|their|my)\b))\b",
    re.IGNORECASE,
)
_AMOUNTS = re.compile(
    r"\b(?:kind|sort|pair|couple|bunch|full|group(?! of (?:girls|boys|people|friends)))"
    r" of\b",
    re.IGNORECASE,
)
_DOING = re.compile(r"[a-z]{3,}ing\b")

# How a name such as 没穿鞋 or 靴を履いていない says that its thing is missing.
_ABSENT_BEFORE = ("没有", "不要", "没", "不", "无", "未")
_ABSENT_AFTER = ("ていない", "いない", "ない", "无い", "なし", "无し", "なく")
_ONLY_VERBS = re.compile(f"^[{lists.VERBS}{lists.HIRAGANA}在着了过]*$")
_HOW_IT_LOOKS = re.compile("色$|^[黑白红蓝绿黄紫灰粉金银棕橙长短大小直卷圆尖]$")
# "long or short hair": looks that share the noun behind them.
_LOOKS = lists.COLOURS | set("long short medium big small large tall straight".split())
# The noun in 黑发 and 蓝眼, as it stands beside a colour: 黑色头发.
_NOUN_OF = {"发": "头发", "眼": "眼睛", "瞳": "眼睛"}
# 蓝色 in 蓝色眼睛, and the long one of 不要长的.
_COLOUR_BEFORE = re.compile("^(?:[黑白红蓝绿黄紫灰粉金银棕橙]|粉红)色?(?=.)")
_LONG_OR_SHORT = frozenset("长短")
# In what no list knows: 文字を入 is 文字 and 入, 气泡和边框 is 气泡 and 边框, but 柔和 one word.
_REST_CUT = re.compile(
    "(?<=[^\u3041-\u3096])([はがをもにへでとやの])(?=[^\u3041-\u3096])"
    "|(?<=[\u4e00-\u9fff]{2})([和与跟及或、的])(?=[\u4e00-\u9fff]{2})"
    "|(?<=[\u4e00-\u9fff]{2})的(?=[图样款])"
)
# 告别, 淹没, 虚无.
_ENDS_WORDS = "别没无"
# Right behind a "not" that has something before it: 眼鏡不要の女の子, 一个人都没有的街道.
_ABOUT_THE_ONE_BEFORE = lists.HIRAGANA + "的嘅"
# Between a single unknown character and a thing: 坐在椅子上 is about the chair.
_AFTER_A_VERB = "在着了到过住上"

IsPhrase = Callable[[Sequence[str]], bool]
IsHere = Callable[[str], bool]


class TypedWord(NamedTuple):
    """One thing the search asks for, or (``without``) asks not to have."""

    typed: str
    compared: str
    without: bool = False
    absent: str = ""  # the shoes of "no shoes"
    # Other things stand beside it in a run without spaces: see ``word_meanings.exact``.
    has_company: bool = False
    either: bool = False  # an "or": this one or the one before is enough


class _Token(NamedTuple):
    typed: str
    stems: Tuple[str, ...]
    is_sign: bool = False  # >_<
    article: str = ""  # the word before it that says nothing: bocchi THE rock


class _Item(NamedTuple):
    """A thing (``word``) or a mark (``said``: the word that makes it)."""

    kind: str
    word: TypedWord | None = None
    said: str = ""


def is_little(word: str) -> bool:
    """Whether an English word says nothing about a picture by itself."""
    return word.lower() in lists.LITTLE_WORDS


def split(query: str, is_phrase: IsPhrase, is_here: IsHere) -> List[TypedWord]:
    """What the search asks for, in the order typed.

    ``is_phrase`` says whether some English words (without their endings, see
    ``word_meanings.name_words``) are one name, ``is_here`` whether the library
    has a tag.
    """
    sense = _Sense(lambda first, second: _as_one(first, second, is_phrase))
    text, signs = _signs_aside(query)
    for clause in _CLAUSES.split(_plain(text)):
        latin: List[str] = []
        for part in clause.split():
            part = signs.get(part, part)
            if word_meanings.is_cjk(part):
                sense.take(_read_latin(latin, is_phrase))
                latin = []
                sense.take(_read_run(part, is_here))
            else:
                latin.append(part)
        sense.take(_read_latin(latin, is_phrase))
        sense.take([_Item(COMMA)])
    return sense.words()


def _as_one(first: str, second: str, is_phrase: IsPhrase) -> str:
    """ "black" and "hair" as "black hair" when that is one name, else ""."""
    if word_meanings.is_cjk(first) != word_meanings.is_cjk(second):
        # "girl without 帽子": no name is written in two languages.
        return ""
    if word_meanings.is_cjk(first):
        return _looking_so(first, second)
    # "blue hair but not long": long hair.
    for noun in dict.fromkeys((second, second.split()[-1])):
        stems = [*word_meanings.name_words(first), *word_meanings.name_words(noun)]
        if stems and is_phrase(stems):
            return f"{first} {noun}"
    return ""


def _looking_so(look: str, thing: str) -> str:
    """黑色 and 头发, or 黑色 and 长发, as 黑色头发 when that is a known name, else ""."""
    # Not every two: 眼镜女孩 may be the name of somebody.
    if not _HOW_IT_LOOKS.search(look):
        return ""
    names = [look + thing, look + _NOUN_OF.get(thing[-1], thing)]
    return next((name for name in names if word_meanings.knows(name)), "")


def _without_weight(part: str) -> str:
    """``hat`` of (hat:1.2), [[hat]] and {hat}; nothing when it is not in brackets."""
    if part[0] not in "([{" or part[-1] not in ")]}":
        return ""
    inside = part.lstrip("([{").rstrip(")]}")
    return _WEIGHT.sub("", inside) or inside


def _signs_aside(query: str) -> Tuple[str, Dict[str, str]]:
    """The text with a mark in place of >_< and :3, whose signs mean other things elsewhere."""
    signs: Dict[str, str] = {}

    def mark(match: re.Match[str]) -> str:
        for text in (match.group(), _without_weight(match.group())):
            if word_meanings.is_sign(text):
                at = chr(_FIRST_MARK + len(signs))
                signs[at] = text
                return f" {at} "
        return match.group()

    return _PARTS.sub(mark, query), signs


def _plain(query: str) -> str:
    """The text without what is no word, and every way to write "not" as one."""
    text = word_meanings.without_marks(_BEHIND_THE_PROMPT.sub("", query))
    text = _NOISE.sub(" ", text if text.strip() else query)
    text = _ANSWERED_NO.sub(" excluded, ", _PUSHED_AWAY.sub(_not_these, text))
    text = _TAKEN_OFF.sub(r"\1 excluded", _NOOO.sub("no", text))
    text = _TAKE_AWAY.sub(" , not ", _AWAY_FROM_US.sub(r"\1", text))
    text = _FREE_OF.sub(r"not \1,", _UNWANTED_LIST.sub(_not_these, text))
    text = _LONE_LIST_COMMA.sub(",", _MINUS.sub(" not ", text))
    text = _EXCEPT.sub(r"不要\1,", _BESIDES.sub("", _NO_NEGATION.sub(" ", text)))
    text = _SUCH_AS.sub(" like ", _SAID_NOT.sub(" not ", text))
    text = _NOT_ONE.sub("not ", _NOT_THERE.sub(" excluded ", text))
    text = _SLASH.sub(" / ", _AND_SIGN.sub("and", _COLOURED.sub(r"\1", text)))
    text = word_meanings.without_apostrophes(text)
    # "a cat next to a girl" is no cat girl.
    return _AMOUNTS.sub(" ", _LONG_JOINERS.sub(" at ", text))


def _not_these(match: re.Match[str]) -> str:
    things = re.split("[,\uff0c]", "".join(group or "" for group in match.groups()))
    return ",".join(f" not {thing}" for thing in things if thing.strip()) + ","


# ----------------------------------------------------------- wanted or unwanted


class _Found:
    """A thing on its way: whether an "and" ties it to the one before, and which one an "or" does."""

    def __init__(
        self, word: TypedWord, is_faint: bool, is_tied: bool, other: _Found | None
    ):
        self.word = word
        self.is_faint = is_faint
        self.is_tied = is_tied
        self.other = other

    def refuse(self) -> None:
        self.word = self.word._replace(without=True, absent="")


class _Sense:
    """Goes through the row once and decides which things must not be there."""

    def __init__(self, as_one: Callable[[str, str], str]) -> None:
        self._as_one = as_one
        self._found: List[_Found] = []
        self._clause = 0  # the first thing of this clause
        self._last = COMMA  # the kind of the last item, and the word that made it
        self._said = ""
        # The next thing is unwanted: by a "not" (NOT), or by an "and" behind an unwanted one (AND).
        self._waits = ""
        # The last "not" had a thing right before it, which it may be about: "hat no".
        self._looks_back = False
        # The thing whose look may be unwanted: "hair that isn't black", "hair but not black".
        self._looked_at: _Found | None = None
        # What carries the last "not" on to another thing: "or" only (OR), "and" too (AND).
        self._reach = AND
        self._goes_on = ""
        # "no hats, glasses, or weapons": the first thing after the comma.
        self._list: int | None = None

    def take(self, items: Sequence[_Item]) -> None:
        for item in items:
            if item.word:
                self._thing(item.word, item.kind == FAINT)
            elif item.kind in _NEGATIONS:
                self._not(item)
            elif item.kind in (NOT_BEFORE, NONE_OF_THEM):
                self._refuse_back(is_all=item.kind == NONE_OF_THEM)
            elif item.kind == COMMA:
                self._comma()
            elif item.kind == BREAK:
                self._break()
            else:
                self._and(item.kind)
            self._last, self._said = item.kind, item.said

    def words(self) -> List[TypedWord]:
        refused = {f.word.compared for f in self._found if f.word.without}
        is_all_faint = all(f.is_faint and not f.word.without for f in self._found)
        wanted = [
            f
            for f in self._found
            if not f.word.without
            and (is_all_faint or not (f.is_faint or f.word.compared in refused))
        ]
        return list(
            dict.fromkeys(
                f.word._replace(either=f in wanted and f.other in wanted)
                for f in self._found
                if f.word.without or f in wanted
            )
        )

    def _thing(self, word: TypedWord, is_faint: bool) -> None:
        other = self._found[-1] if self._last == OR and self._found else None
        found = _Found(word, is_faint, self._last in (AND, OR), other)
        # "without glasses and smiling": she smiles.
        joined = self._waits == AND and not _DOING.match(word.compared)
        if self._waits == NOT or joined:
            if self._looked_at and self._last in _NEGATIONS:
                # "hair that isn't black": it is the black hair that must not be there.
                name = self._as_one(word.compared, self._looked_at.word.compared)
                found.word = TypedWord(name, name) if name else word
            found.refuse()
            self._goes_on = self._reach
        else:
            self._goes_on = OR if word.absent else ""
        self._found.append(found)
        self._waits = ""

    def _not(self, item: _Item) -> None:
        is_behind = self._last in (THING, FAINT)
        is_same_clause = len(self._found) > self._clause
        self._looked_at = (
            self._found[-1]
            if is_same_clause and (is_behind or self._last == BREAK)
            else None
        )
        # Never "rain without them".
        self._looks_back = is_behind and item.said not in _ONLY_FORWARD
        # "with no hat and red shoes": the shoes are there.
        is_narrow = item.kind == NOT_EITHER_SIDE and self._said in _HAVING
        self._reach = OR if is_narrow else AND
        self._waits = NOT
        self._goes_on = ""
        self._list = None

    def _refuse_back(self, is_all: bool = False) -> None:
        for found in reversed(self._found[self._clause :]):
            found.refuse()
            if not (found.is_tied or is_all):
                break
        self._waits = self._goes_on = ""
        self._list = None

    def _and(self, kind: str) -> None:
        if kind == OR and self._list is not None:
            # At the start of its clause, or in the first one behind the "not".
            if self._last == COMMA or self._list == self._clause:
                for found in self._found[self._list :]:
                    found.refuse()
                self._goes_on, self._reach = AND, AND
        if self._goes_on == AND or (self._goes_on and kind in (OR, LIKE)):
            self._waits = AND if kind in (AND, LIST) else NOT

    def _break(self) -> None:
        if self._waits == AND:
            self._waits = ""
        self._goes_on = ""
        self._list = None

    def _comma(self) -> None:
        if self._waits == NOT and self._looks_back:
            self._refuse_back()
        elif self._goes_on:
            self._list = len(self._found)
        self._waits = self._goes_on = ""
        self._clause = len(self._found)


# ---------------------------------------------------------------------- English


def _read_latin(parts: Sequence[str], is_phrase: IsPhrase) -> List[_Item]:
    tokens: List[_Token] = []
    article = ""
    for part in parts:
        if part.lower() in lists.ARTICLES:
            article = f"{part} "
        else:
            tokens.append(_token(part)._replace(article=article))
            article = ""
    groups = _phrases(
        _without_asking([t for t in tokens if t.stems or _mark(t)]), is_phrase
    )
    items: List[_Item] = []
    for number, group in enumerate(groups):
        name = group[0].typed.lower()
        if len(group) > 1:
            items.append(_thing_of(group))
        elif _mark(group[0]):
            items.append(_Item(_mark(group[0]), said=name))
        elif name in lists.PEOPLE:
            items.append(_thing_of(group, FAINT if is_little(name) else THING))
        elif not is_little(name) and not _is_digit(group[0]):
            if _is_deed(items, name) and _names_a_thing(groups[number + 1 :]):
                continue
            shared = _shared_noun(groups, number, is_phrase)
            items.append(_thing_of((*group, shared) if shared else group))
            if shared:
                items.append(_Item(AND))
    return items


def _token(typed: str) -> _Token:
    if word_meanings.is_sign(typed):
        return _Token(typed, (typed.lower(),), is_sign=True)
    return _Token(typed, tuple(word_meanings.name_words(typed)))


def _thing_of(group: Sequence[_Token], kind: str = THING) -> _Item:
    first, *others = group
    typed = " ".join([first.typed, *(token.article + token.typed for token in others)])
    typed = typed.replace(" / ", "/")
    absent = ""
    if len(group) > 1 and _mark(group[0]) in _NEGATIONS:
        absent = " ".join(token.typed for token in group[1:])
        absent = "" if is_little(group[-1].typed) else absent
    if NOBODY in word_meanings.english(typed):
        absent = "people"
    return _Item(kind, TypedWord(typed, typed.lower(), absent=absent or _less(typed)))


def _less(typed: str) -> str:
    """The hat of "hatless", which is another name for a tag: no_headwear. "" for sleeveless."""
    thing = typed[: -len("less")]
    is_missing = typed.lower().endswith("less") and word_meanings.is_thing(
        thing.lower()
    )
    tags = word_meanings.english(typed) if is_missing else {}
    return thing if any(tag.startswith("no_") for tag in tags) else ""


def _is_deed(items: Sequence[_Item], name: str) -> bool:
    """Behind a "not", "holding" is only on the way to the thing: not holding a bow."""
    return name in lists.HANDLING and bool(items) and items[-1].kind in _NEGATIONS


def _names_a_thing(groups: Sequence[Tuple[_Token, ...]]) -> bool:
    return any(len(g) > 1 or not (_mark(g[0]) or is_little(g[0].typed)) for g in groups)


def _mark(token: _Token) -> str:
    return lists.ENGLISH_MARKS.get(token.typed.lower(), "")


def _is_digit(token: _Token) -> bool:
    """A lone 3 or 1.2 says nothing; 2024 may stand in a prompt."""
    return all(len(stem) == 1 and stem.isdigit() for stem in token.stems)


def _without_asking(tokens: List[_Token]) -> List[_Token]:
    """ "a picture of ..." at the beginning says nothing about the picture."""
    for at, token in enumerate(tokens[:-1]):
        word = token.typed.lower()
        if (
            word in lists.PICTURE
            and tokens[at + 1].typed.lower() in lists.AFTER_PICTURE
        ):
            return tokens[at + 2 :]
        if not is_little(word):
            break
    return tokens


def _phrases(tokens: List[_Token], is_phrase: IsPhrase) -> List[Tuple[_Token, ...]]:
    """The tokens in groups: the known names of several words that cover most, then single ones."""
    best: List[Tuple[int, int]] = [(0, 0)]
    for end in range(1, len(tokens) + 1):
        value, start = -1, end - 1
        # The shortest group first: on a tie the name further left stays whole.
        for size in range(1, min(_LONGEST_PHRASE, end) + 1):
            group = tokens[end - size : end]
            stems = [stem for token in group for stem in token.stems]
            has_sign = any(token.is_sign for token in group)
            if (
                len(stems) > 1
                and not has_sign
                and (
                    stems == lists.NO_ONE
                    or word_meanings.is_title(stems)
                    or is_phrase(stems)
                )
            ):
                worth = len(stems) ** 2
            elif size == 1:
                worth = 0 if is_little(group[0].typed) else 1
            else:
                continue
            if best[end - size][0] + worth > value:
                value, start = best[end - size][0] + worth, end - size
        best.append((value, start))
    groups: List[Tuple[_Token, ...]] = []
    end = len(tokens)
    while end:
        start = best[end][1]
        groups.append(tuple(tokens[start:end]))
        end = start
    return groups[::-1]


def _shared_noun(
    groups: List[Tuple[_Token, ...]], number: int, is_phrase: IsPhrase
) -> _Token | None:
    """ "long blue hair" is long hair and blue hair: the noun that 'long' belongs to as well."""
    is_look = groups[number][0].typed.lower() in _LOOKS
    for group in groups[number + 1 :]:
        if is_look and _mark(group[0]) == OR:
            continue  # "long or short hair"
        if len(group) > 1:
            noun = group[-1]
            stems = [*groups[number][0].stems, *noun.stems]
            return noun if is_phrase(stems) else None
        if is_little(group[0].typed) or _mark(group[0]):
            return None
    return None


# --------------------------------------------------------- Chinese and Japanese


def _read_run(typed: str, is_here: IsHere) -> List[_Item]:
    """A run without spaces: known names, marks, and the parts no list knows."""
    folded = everyday_names.fold(typed)
    is_word = len(typed) == 1 or word_meanings.knows(typed, is_here)
    if is_word and not (folded in lists.CJK_MARKS or folded in lists.JOINERS):
        return [_Item(THING, _named(typed, folded))]
    pieces = _whole_words(word_meanings.cut(typed, lists.CJK_MARKS, is_here))
    items: List[_Item] = []
    at = 0
    for number, (text, kind) in enumerate(pieces):
        start, at = at, at + len(text)
        behind = pieces[number + 1 :]
        if kind == word_meanings.NAME:
            # 油画风 is a style, no wind.
            is_style = text == "风" and pieces[number - 1].kind == kind and number
            is_deed = _is_deed(items, text) and _leads_to_a_thing(behind)
            if not (is_style or is_deed):
                items.append(_Item(THING, _named(typed[start:at], text)))
        elif kind == word_meanings.SKIPPED:
            mark = lists.CJK_MARKS[text]
            if mark:
                items.append(_Item(mark, said=text))
            elif text in lists.PEOPLE:
                items.append(_Item(FAINT, TypedWord(typed[start:at], text)))
        else:
            items += _read_rest(typed[start:at], text, _leads_to_a_thing(behind))
    return _facing(_in_company(_sharing(items)), pieces)


def _sharing(items: List[_Item]) -> List[_Item]:
    """黑色或红色头发 is black hair or red hair."""
    shared = list(items)
    for at, (item, joiner, behind) in enumerate(zip(items, items[1:], items[2:])):
        if item.word and joiner.kind == OR and behind.word:
            noun = _COLOUR_BEFORE.sub("", behind.word.compared)
            is_colour = noun != behind.word.compared
            name = _looking_so(item.word.compared, noun) if is_colour else ""
            if name:
                shared[at] = item._replace(word=TypedWord(name, name))
    return shared


def _in_company(items: List[_Item]) -> List[_Item]:
    """花火 is also somebody's name, but fireworks in 看花火的女孩. Beside others that are
    somebody it may be meant: 花火和流萤."""
    things = [item.word for item in items if item.word and item.kind == THING]
    if all(word_meanings.is_somebody(word.compared) for word in things):
        return items
    return [
        item._replace(word=item.word._replace(has_company=len(things) > 1))
        if item.word
        else item
        for item in items
    ]


def _whole_words(pieces: List[word_meanings.Piece]) -> List[word_meanings.Piece]:
    """别 says "not" in 别戴帽子, but not in 别墅 or 告别: beside a character no list knows
    it is part of a word that no list knows. 不 does not end such words: 一脸不高兴."""
    whole: List[word_meanings.Piece] = []
    for number, piece in enumerate(pieces):
        if len(piece.text) == 1 and lists.CJK_MARKS.get(piece.text) == NOT:
            before = whole[-1].text[-1] if whole and _is_rest(whole[-1]) else ""
            before = before if piece.text in _ENDS_WORDS else ""
            after = pieces[number + 1] if number + 1 < len(pieces) else None
            behind = after.text[0] if after and _is_rest(after) else ""
            if _is_strange(before) or _is_strange(behind):
                piece = word_meanings.Piece(piece.text, word_meanings.REST)
        if _is_rest(piece) and whole and _is_rest(whole[-1]):
            piece = word_meanings.Piece(whole.pop().text + piece.text, piece.kind)
        whole.append(piece)
    return whole


def _leads_to_a_thing(behind: Sequence[word_meanings.Piece]) -> bool:
    """坐 in 没坐一张椅子 is only what is done with the chair; in 不坐的女孩 it is meant."""
    for piece in behind:
        if piece.kind != word_meanings.SKIPPED:
            return piece.kind == word_meanings.NAME or _is_strange(piece.text[0])
        if lists.CJK_MARKS[piece.text]:
            break
    return False


def _is_rest(piece: word_meanings.Piece) -> bool:
    return piece.kind == word_meanings.REST


def _is_strange(character: str) -> bool:
    return word_meanings.is_cjk(character) and character not in (
        *lists.JOINERS,
        *lists.VERBS,
        *lists.PEOPLE,
    )


def _read_rest(typed: str, text: str, leads_on: bool) -> List[_Item]:
    """What stands between the names: words no list knows, or only what joins."""
    items: List[_Item] = []
    at = 0
    for match in _REST_CUT.finditer(text):
        items += _read_unknown(
            typed[at : match.start()], text[at : match.start()], False
        )
        items += _rest_marks(match.group())
        at = match.end()
    return items + _read_unknown(typed[at:], text[at:], leads_on)


def _read_unknown(typed: str, text: str, leads_on: bool) -> List[_Item]:
    if text in lists.AND_BY_ITSELF:
        return [_Item(AND, said=text)]
    if len(text) > 1 and all(character in lists.COLOUR_WORDS for character in text):
        # 红白 and 红蓝: one colour each.
        return [_Item(THING, TypedWord(*pair)) for pair in zip(typed, text)]
    word = text.strip(lists.JOINERS)
    if len(word) > 2:
        word = word.removeprefix("要")  # 要冷酷: wanted
    lead, _word, tail = text.partition(word) if word else (text, "", "")
    # 和风 and 及腰 are words by themselves, not "and 风".
    items = [] if len(word) == 1 and _is_strange(word) else _rest_marks(lead)
    if word in lists.SUFFIXES:
        word = ""
    # 露出 in 露出肚子 only leads on; 画画 in 画画的女孩 is meant.
    # 长 is what hair does in 留长, and how it looks in 不要长的.
    is_look = word in _LONG_OR_SHORT and tail[:1] == "的"
    if (
        is_look
        or word.strip(lists.VERBS)
        or (len(word) > 1 and (tail or not leads_on))
    ):
        is_faint = len(word) == 1 and word not in lists.PEOPLE
        # 坐 in 没坐在椅子上 is what is done with the chair.
        is_deed = tail[0] in _AFTER_A_VERB if tail else leads_on
        if not (is_faint and is_deed):
            start = len(lead)
            thing = TypedWord(typed[start : start + len(word)], word)
            items.append(_Item(FAINT if is_faint else THING, thing))
    return items + _rest_marks(tail)


def _rest_marks(text: str) -> List[_Item]:
    if text in lists.AND_BY_ITSELF:  # the と of と透
        return [_Item(AND, said=text)]
    return [
        _Item(lists.REST_MARKS[character], said=character)
        for character in text
        if character in lists.REST_MARKS
    ]


def _facing(items: List[_Item], pieces: Sequence[word_meanings.Piece]) -> List[_Item]:
    """帽子不要 is about the hat: nothing stands behind this "not", or only grammar."""
    turned: List[_Item] = []
    for number, item in enumerate(items):
        has_before = any(before.word for before in turned)
        if item.kind == NOT_EITHER_SIDE and has_before:
            behind = items[number + 1].kind if number + 1 < len(items) else ""
            is_last = not behind and item.said not in lists.MAY_START_ANEW
            if (
                is_last
                or behind in (LIST, AND, OR, BREAK)
                or _is_about_the_one_before(item.said, pieces)
            ):
                item = _Item(NOT_BEFORE, said=item.said)
        turned.append(item)
    return turned


def _is_about_the_one_before(said: str, pieces: Sequence[word_meanings.Piece]) -> bool:
    texts = [piece.text for piece in pieces]
    at = texts.index(said) + 1 if said in texts else len(texts)
    return at < len(texts) and texts[at][0] in _ABOUT_THE_ONE_BEFORE


def _named(typed: str, name: str) -> TypedWord:
    absent = _nobody(name) or _absent(name)
    start = name.find(absent)
    return TypedWord(typed, name, absent=typed[start : start + len(absent)])


def _nobody(name: str) -> str:
    """The 人 of 空无一人; "" for a name that is about anything else."""
    if NOBODY not in word_meanings.exact(name):
        return ""
    return min((who for who in lists.PEOPLE if who in name), key=len, default="")


def _absent(name: str) -> str:
    """The shoes of 没穿鞋 (no_shoes) and the glasses of 眼鏡なし; "" for any other name."""

    def is_name(text: str) -> bool:
        return word_meanings.cut(text) == [(text, word_meanings.NAME)]

    for negation in _ABSENT_BEFORE:
        if name.startswith(negation):
            for start in range(len(negation), len(name)):
                if is_name(name[start:]):
                    return name[start:]
                if not _ONLY_VERBS.match(name[len(negation) : start + 1]):
                    break
    for negation in _ABSENT_AFTER:
        if name.endswith(negation):
            for end in range(len(name) - len(negation), 0, -1):
                if is_name(name[:end]):
                    return name[:end]
                if not _ONLY_VERBS.match(name[end - 1 : -len(negation)]):
                    break
    return ""
