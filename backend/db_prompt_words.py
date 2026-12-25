"""The words of all prompts of the open library, each with how many pictures have it.

Beside its plain words a prompt has its pieces as they are written ("1.2::smile::",
two lines in one), so that a word looked for that way is found. The list names the
plain words only, and a picture counts once for a word, however it is written there.
"""

import re
from collections import Counter
from typing import Any, Dict, List, Optional

from db_core import get_db
from db_helpers import escape_like_pattern, normalize_prompt_token
from db_tags import _search_rank
from library_context import current_library_sql
from prompt_words import plain_prompt_words

# Nothing in it weighs, parts or stands for a tag: such a token is a plain word as it is.
_SIMPLE = re.compile(r"[^\s()\[\]{}<>:|\\]+(?: [^\s()\[\]{}<>:|\\]+)*")
_FROM = "FROM image_prompt_tokens f INNER JOIN images i ON i.id = f.image_id WHERE "


def _count_words(cursor, where: str, params: List[Any]) -> Counter:
    cursor.row_factory = None
    # Each token of a picture once: (picture, token).
    rows = cursor.execute(f"SELECT f.image_id, f.token {_FROM}{where}", params).fetchall()
    counts = Counter(token for _image_id, token in rows)
    # The spellings that stand for other words than themselves.
    unusual = {
        token: words
        for token in counts
        if not _SIMPLE.fullmatch(token) and (words := plain_prompt_words(token)) != {token}
    }
    for token in unusual:
        del counts[token]
    meant = {(image_id, word) for image_id, token in rows if token in unusual for word in unusual[token]}
    # What a picture also has written plain is counted already.
    counts.update(word for _image_id, word in meant.difference(rows))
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
