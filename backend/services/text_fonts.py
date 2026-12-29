"""Fonts for text drawn into pictures: each character with a font of this computer that has it.

Pillow's own font knows plain English letters only and draws everything else
as an empty box, without an error.
"""

from __future__ import annotations

import itertools
import unicodedata
from functools import lru_cache
from typing import Optional, Sequence

from PIL import ImageFont, features

# Checked in this order. The first ones know Chinese, Japanese and Latin letters.
SYSTEM_FONTS = (
    r"C:\Windows\Fonts\msyh.ttc",
    r"C:\Windows\Fonts\msyhbd.ttc",
    r"C:\Windows\Fonts\simhei.ttf",
    r"C:\Windows\Fonts\msjh.ttc",
    r"C:\Windows\Fonts\YuGothM.ttc",
    r"C:\Windows\Fonts\malgun.ttf",
    r"C:\Windows\Fonts\segoeui.ttf",
    r"C:\Windows\Fonts\seguisym.ttf",
    r"C:\Windows\Fonts\LeelawUI.ttf",
    r"C:\Windows\Fonts\seguihis.ttf",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/google-noto-cjk/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/truetype/wqy/wqy-microhei.ttc",
    "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/System/Library/Fonts/PingFang.ttc",
    "/System/Library/Fonts/Hiragino Sans GB.ttc",
    "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
)
_LOOK_SIZE = 24
# No font has a picture for it: what is drawn for it is the font's empty box.
_NO_CHARACTER = "\uffff"
# Joins or colours the characters beside it and shows nothing of its own.
_UNSEEN = frozenset("\u200b\u200c\u200d\u2060\ufe0e\ufe0f\ufeff")
# Hebrew and Arabic run from right to left, letters of Arabic and of these blocks (Devanagari to
# Sinhala, Myanmar, Khmer) join: without the raqm library Pillow puts them down one by one.
_RIGHT_TO_LEFT = frozenset({"R", "AL"})
_JOINING = ((0x0900, 0x0DFF), (0x1000, 0x109F), (0x1780, 0x17FF))

Font = ImageFont.FreeTypeFont | ImageFont.ImageFont


class NoFontForText(ValueError):
    """``characters`` cannot be drawn: no font is known for them, or their letters would not join."""

    def __init__(self, characters: str) -> None:
        super().__init__(characters)
        self.characters = characters


@lru_cache(maxsize=64)
def _load(path: Optional[str], size: int) -> Optional[Font]:
    """The font at ``path`` (None: the one Pillow brings); None when it is not there."""
    if path is None:
        return ImageFont.load_default(size)
    try:
        return ImageFont.truetype(path, size)
    except OSError:
        return None


def _drawn(font: Font, character: str) -> tuple[tuple[int, int], bytes]:
    mask = font.getmask(character)
    return mask.size, bytes(mask)


def _needs_layout(character: str) -> bool:
    return unicodedata.bidirectional(character) in _RIGHT_TO_LEFT or any(
        first <= ord(character) <= last for first, last in _JOINING
    )


@lru_cache(maxsize=4096)
def _has(path: Optional[str], character: str) -> bool:
    if _needs_layout(character) and not features.check("raqm"):
        return False
    font = _load(path, _LOOK_SIZE)
    return font is not None and _drawn(font, character) != _drawn(font, _NO_CHARACTER)


def text_runs(
    text: str, size: int, paths: Optional[Sequence[Optional[str]]] = None
) -> list[tuple[str, Font]]:
    """``text`` in pieces, each with a font that has all its characters.

    One piece when one font has them all: the first of ``paths`` that does.
    Without ``paths`` plain English gets Pillow's own font. Raises :class:`NoFontForText` rather
    than drawing an empty box.
    """
    paths = paths or (None, *SYSTEM_FONTS)
    text = "".join(c for c in text if c not in _UNSEEN)
    needed = [c for c in dict.fromkeys(text) if not c.isspace()]
    whole = next((path for path in paths if all(_has(path, c) for c in needed)), "")
    if whole != "":
        return [(text, _load(whole, size))]
    without = "".join(c for c in needed if not any(_has(path, c) for path in paths))
    if without:
        raise NoFontForText(without)
    # The font with the most characters draws what it can, the others the rest.
    order = sorted(SYSTEM_FONTS, key=lambda path: -sum(_has(path, c) for c in needed))
    pieces: list[tuple[str, Optional[str]]] = []
    for character in text.replace("\n", " "):
        last = pieces[-1][1] if pieces else order[0]
        path = (
            last
            if character.isspace()
            else next(one for one in (*order, None) if _has(one, character))
        )
        if pieces and path == last:
            pieces[-1] = (pieces[-1][0] + character, path)
        else:
            pieces.append((character, path))
    return [(piece, _load(path, size)) for piece, path in pieces]


# A line does not start with the first ones and does not end with the second ones.
_NOT_FIRST = frozenset("，。、！？：；）」』】》〉”’…～·,.!?:;)]}")
_NOT_LAST = frozenset("（「『【《〈“‘([{")


def _can_break(before: str, after: str) -> bool:
    if before.isspace():
        return True
    if after in _NOT_FIRST or before in _NOT_LAST or after.isspace():
        return False
    return any(unicodedata.east_asian_width(c) in "WF" for c in (before, after))


def in_rows(runs: list[tuple[str, Font]], width: float) -> list[list[tuple[str, Font]]]:
    """``runs`` in rows no longer than ``width``.

    A row ends after a space or beside a Chinese character; inside a word only
    when that word alone is too long.
    """
    rows: list[list[tuple[str, Font, float]]] = [[]]
    for letter in ((c, font, font.getlength(c)) for piece, font in runs for c in piece):
        row = rows[-1]
        if row and not letter[0].isspace() and sum(one[2] for one in row) + letter[2] > width:
            after = [one[0] for one in row[1:]] + [letter[0]]
            ends = [at for at, c in enumerate(after, 1) if _can_break(row[at - 1][0], c)]
            at = ends[-1] if ends else len(row)
            rows[-1:] = [row[:at], row[at:]]
        rows[-1].append(letter)
    return [_joined(row) for row in rows]


def _joined(row: list[tuple[str, Font, float]]) -> list[tuple[str, Font]]:
    while row and row[-1][0].isspace():
        row = row[:-1]
    return [
        ("".join(one[0] for one in group), font)
        for font, group in ((k, list(g)) for k, g in itertools.groupby(row, key=lambda one: one[1]))
    ]


def on_one_line(
    runs: list[tuple[str, Font]],
) -> tuple[list[tuple[float, str, dict]], float]:
    """Each piece with its place in the line, all on one base line; and how long the line is."""
    placed, x = [], 0.0
    for piece, font in runs:
        placed.append((x, piece, {"font": font, "anchor": "ls"}))
        x += font.getlength(piece)
    return placed, x
