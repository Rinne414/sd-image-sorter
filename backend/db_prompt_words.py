"""The words of all prompts of the open library, each with how many pictures have it.

Beside its plain words a prompt has its pieces as they are written ("1.2::smile::",
two lines in one), so that a word looked for that way is found. The list names the
plain words only, and a picture counts once for a word, however it is written there.
"""

import re
from collections import Counter
from typing import Any, Dict, FrozenSet, List, Optional, Set

from db_core import get_db
from db_helpers import escape_like_pattern, normalize_prompt_token
from db_search_index import PROMPT_TEXTS
from db_tags import _search_rank
from library_context import current_library_sql
from prompt_words import extract_prompt_tokens, has_words_against, plain_prompt_words

# Nothing in it weighs, parts or stands for a tag: such a token is a plain word as it is.
_SIMPLE = re.compile(r"[^\s()\[\]{}<>:|\\]+(?: [^\s()\[\]{}<>:|\\]+)*")
# All tokens of one picture after the other, straight from the two indexes.
_BETWEEN = "\x1f"
_TOKENS = (
    f"SELECT i.id, GROUP_CONCAT(f.token, '{_BETWEEN}') FROM images i "
    "CROSS JOIN image_prompt_tokens f ON f.image_id = i.id WHERE {} GROUP BY i.id"
)
_TEXTS_AT_ONCE = 500


def _other_words(token: str) -> FrozenSet[str]:
    """The plain words an unusual spelling stands for; none when it is a plain word itself."""
    if _SIMPLE.fullmatch(token):
        return frozenset()
    words = frozenset(plain_prompt_words(token))
    return frozenset() if words == {token} else words or frozenset({""})


def _said_so(cursor, unsure: Dict[int, Set[str]]) -> Counter:
    """How many of these pictures have each word when their whole prompts are read."""
    counts: Counter = Counter()
    ids = sorted(unsure)
    for at in range(0, len(ids), _TEXTS_AT_ONCE):
        some = ids[at : at + _TEXTS_AT_ONCE]
        rows = cursor.execute(
            f"SELECT i.id, {', '.join(PROMPT_TEXTS)} FROM images i WHERE i.id IN ({', '.join('?' * len(some))})", some
        )
        for image_id, *texts in rows:
            words = unsure[image_id]
            if any(map(has_words_against, texts)):
                words = words & set().union(*map(extract_prompt_tokens, texts))
            counts.update(words)
    return counts


def _count_words(cursor, where: str, params: List[Any]) -> Counter:
    cursor.row_factory = None
    counts: Counter = Counter()
    others: Dict[str, FrozenSet[str]] = {}
    unsure: Dict[int, Set[str]] = {}
    for image_id, joined in cursor.execute(_TOKENS.format(where), params):
        tokens = joined.split(_BETWEEN)
        counts.update(tokens)
        meant: Set[str] = set()
        ends: Set[str] = set()
        for token in tokens:
            words = others.get(token)
            if words is None:
                words = others[token] = _other_words(token)
            if words:
                # The end of a weight over several words; only the prompt says whether it was a negative one.
                (ends if token.endswith("::") else meant).update(words)
        # What a picture also has written plain is counted already.
        if meant:
            counts.update(meant.difference(tokens))
        if ends := ends.difference(tokens, meant):
            unsure[image_id] = ends
    for token, words in others.items():
        if words:
            del counts[token]
    counts.update(_said_so(cursor, unsure))
    counts.pop("", None)
    return counts


def get_all_prompt_tokens(*, limit: Optional[int] = None, search_query: Optional[str] = None) -> Dict[str, Any]:
    """The plain words of all prompts, the most used first; with a query the closest ones first."""
    query = normalize_prompt_token(search_query or "").replace("\\", "")
    where, library = current_library_sql("i.library_id")
    params: List[Any] = list(library)
    if query:
        where += " AND REPLACE(f.token, '\\', '') LIKE ? ESCAPE '\\'"
        params.append(f"%{escape_like_pattern(query)}%")
    with get_db() as conn:
        counts = _count_words(conn.cursor(), where, params)

    words = sorted(
        ((word, count) for word, count in counts.items() if query in word),
        key=lambda one: (_search_rank(one[0], query) if query else 0, -one[1], one[0]),
    )
    shown = words if limit is None else words[: max(0, int(limit))]
    return {
        "prompts": [{"prompt": word, "count": count} for word, count in shown],
        "total": len(words),
        "query": query,
    }
