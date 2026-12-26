"""Chinese and Japanese words typed into the Gallery search, read as tags.

The search box matches file names, prompts and captions, which are in English,
so "猫耳" found nothing although the program ships a table that knows 猫耳 is
``cat_ears`` (the one the tag type-ahead uses). This looks a typed word up in
that table as a whole name, never as a part of one: "猫" must not quietly
become ``cat_ears``.

Several tags can carry the same Chinese name. Those the user's library has
come first; among them the tag the word is the everyday name of beats one that
only also uses it (裙子 is skirt before dress), and then the one with more
pictures. When the library has none of them the surest one is returned with
``pictures`` 0, so the caller can still search the prompt text for its English
words.

A colour or a part of the body is no name of a tag: 蓝色 stands in the table beside
``blue_male_underwear`` and 红 beside somebody of Arknights. The closest search reads
such a word as every blue or red thing the library has. 红色衣服 is no single tag either,
but red_dress, red_jacket and more: it is left to the closest search as well.
"""

from __future__ import annotations

import sqlite3
from typing import Any, Dict, Iterable

from services import word_meanings

MAX_WORDS = 20


def _library_counts(tags: Iterable[str]) -> Dict[str, int]:
    """How many pictures of the library carry each tag (written with underscores or spaces)."""
    import database

    wanted = list(dict.fromkeys(tags))
    if not wanted:
        return {}
    # Both spellings by exact value, so the tag index answers (no scan of the table).
    spellings = list(dict.fromkeys([*wanted, *(tag.replace("_", " ") for tag in wanted)]))
    marks = ",".join("?" for _ in spellings)
    sql = f"SELECT tag, COUNT(DISTINCT image_id) FROM tags WHERE tag IN ({marks}) GROUP BY tag"
    counts: Dict[str, int] = {}
    try:
        conn = database.get_connection()
        try:
            for tag, pictures in conn.execute(sql, spellings).fetchall():
                name = str(tag).replace(" ", "_")
                counts[name] = counts.get(name, 0) + int(pictures)
        finally:
            conn.close()
    except sqlite3.Error:
        return {}
    return counts


def lookup(words: Iterable[str]) -> Dict[str, Dict[str, Any]]:
    """``{word: {"tag", "pictures"}}`` for every word the table knows as a whole name.

    Without words it only gets the tables ready: the page asks like that when the
    search box gets the focus.
    """
    word_meanings.prepare()
    result: Dict[str, Dict[str, Any]] = {}
    for word in list(dict.fromkeys(str(w).strip() for w in words if str(w).strip()))[
        :MAX_WORDS
    ]:
        if word_meanings.in_english(word) or word_meanings.is_several_pieces(word):
            continue
        meant = word_meanings.exact(word)
        if not meant:
            continue
        counts = _library_counts(meant)
        # The table's own order (most common tag first) breaks the last ties.
        best = max(
            meant, key=lambda tag: (counts.get(tag, 0) > 0, meant[tag], counts.get(tag, 0))
        )
        result[word] = {"tag": best, "pictures": counts.get(best, 0)}
    return result
