"""What a script writes under the pointer or for a screen reader comes from the language files.

A tooltip or spoken name written straight into a script stays English in the
Chinese program (nine places on 2026-12-28, among them the preset buttons of
the random prompt page). Such a text is easy to miss: nothing on the screen
shows it until the pointer rests there.
"""

from __future__ import annotations

import re
from pathlib import Path

FRONTEND = Path(__file__).resolve().parents[2] / "frontend" / "js"

# title="Load preset", setAttribute('aria-label', 'Close') and el.title = 'Click to …'.
WRITTEN = re.compile(
    r"""(?:\b(?:title|aria-label|placeholder)="[A-Z][a-z][^"$]*")"""
    r"""|(?:setAttribute\('(?:title|aria-label|placeholder)',\s*'[A-Z][a-z][^']*'\))"""
    r"""|(?:\.(?:title|placeholder|ariaLabel)\s*=\s*'[A-Z][a-z][^']*')"""
)
COMMENT = re.compile(r"^\s*(?://|\*|/\*)")


def written_texts(root: Path) -> list[str]:
    found = []
    for path in sorted(root.rglob("*.js")):
        if "vendor" in path.parts or "lang" in path.parts:
            continue
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            # The words of the page's language follow at once.
            if COMMENT.match(line) or "data-i18n-aria" in line or "data-i18n-title" in line:
                continue
            found += [f"{path.relative_to(root).as_posix()}:{number} {hit.group(0)}" for hit in WRITTEN.finditer(line)]
    return found


def test_no_tooltip_or_spoken_name_is_written_into_a_script():
    found = written_texts(FRONTEND)
    assert not found, "take these from the language files (I18n.t):\n" + "\n".join(found)


def test_the_check_sees_each_way_of_writing_one(tmp_path):
    (tmp_path / "one.js").write_text(
        "box.innerHTML = `<button title=\"Load preset\"></button>`;\n"
        "el.setAttribute('aria-label', 'Quick preview');\n"
        "el.title = 'Click to exclude';\n"
        "// title=\"In a comment\"\n"
        "el.title = t('a.key', 'Click to exclude');\n",
        encoding="utf-8",
    )
    assert len(written_texts(tmp_path)) == 3
