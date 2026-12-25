"""A typed search made plain before its words are looked at (``typed_words``).

``plain`` takes away what is no word (weights, LoRA names, what a program wrote
behind the prompt) and writes every way to say "not" as one: "hat: no", "-hat",
"get rid of the hat", 不要：帽子. ``signs_aside`` keeps faces such as >_< from
being read as signs.
"""

from __future__ import annotations

import re
from typing import Dict, Tuple

from services import typed_word_lists as lists
from services import word_meanings

_PARTS = re.compile("[^\\s,\uff0c\u3001]+")
_WEIGHT = re.compile(r":\d+(?:\.\d+)?$")
# Unicode leaves these characters without a meaning.
_FIRST_MARK = 0xE000
CLAUSES = re.compile(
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


def _without_weight(part: str) -> str:
    """``hat`` of (hat:1.2), [[hat]] and {hat}; nothing when it is not in brackets."""
    if part[0] not in "([{" or part[-1] not in ")]}":
        return ""
    inside = part.lstrip("([{").rstrip(")]}")
    return _WEIGHT.sub("", inside) or inside


def signs_aside(query: str) -> Tuple[str, Dict[str, str]]:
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


def plain(query: str) -> str:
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
