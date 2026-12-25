"""The red button of a question says what happens ("Delete", "Clear library"), not "Yes, proceed"."""

import re
from pathlib import Path

FRONTEND = Path(__file__).resolve().parents[2] / "frontend"
ASKED = re.compile(r"(?<!function )\b(?:showConfirm|confirmAsync)\(")
# The two ways to ask hand the words on; their own code is no question.
OWN = {"app/analytics-export.js", "app/toasts-modals.js"}


def _call(source: str, start: int) -> str:
    """The text between the brackets of the call that starts there."""
    depth = 1
    end = start
    while depth and end < len(source):
        depth += {"(": 1, ")": -1}.get(source[end], 0)
        end += 1
    return source[start:end]


def _questions():
    for path in sorted((FRONTEND / "js").rglob("*.js")):
        name = path.relative_to(FRONTEND / "js").as_posix()
        source = re.sub(r"^\s*(?://|\*|/\*).*$", "", path.read_text(encoding="utf-8"), flags=re.M)
        for found in ASKED.finditer(source):
            yield name, _call(source, found.end())


def test_every_question_names_what_its_button_does():
    nameless = [
        f"{name}: {' '.join(call.split())[:90]}"
        for name, call in _questions()
        if "okKey" not in call and "okLabel" not in call and "...(asked" not in call and name not in OWN
    ]
    assert nameless == [], "give these questions an okKey ('answer.…') or an okLabel"


def test_the_names_stand_in_both_languages():
    keys = {key for _, call in _questions() for key in re.findall(r"okKey: '([^']+)'", call)}
    keys |= {key for _, call in _questions() for key in re.findall(r"'(answer\.[A-Za-z]+)'", call)}
    assert len(keys) > 15
    for language in ("en", "zh-CN"):
        pack = (FRONTEND / "js" / "lang" / f"{language}.js").read_text(encoding="utf-8")
        assert [key for key in sorted(keys) if f"'{key}':" not in pack] == []
