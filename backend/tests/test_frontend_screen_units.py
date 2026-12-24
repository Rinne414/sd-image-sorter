"""Lengths tied to the screen know the page's scale (2026-12-23).

On large screens ``frontend/js/ui-scale.js`` scales the whole page (1.3 at 2560
wide). The browser scales ``vh`` and ``vw`` with it, so ``100vh`` is 1.3 screens
there: every page of the program could be scrolled hundreds of pixels into
nothing. ``ui-refresh.css`` defines the units that take the scale out again:
``--ui-vh``, ``--ui-vw``, ``--ui-viewport-height``, ``--ui-viewport-width`` and
``--ui-viewport-below-nav``.
"""

from __future__ import annotations

import re
from pathlib import Path

FRONTEND = Path(__file__).resolve().parents[2] / "frontend"

# Windows of their own: ui-scale.js does not run in them.
OWN_WINDOWS = {"reference.css", "quick-collect.css"}

DEFINITION = re.compile(r"--ui-v[hw]: calc\(1v[hw] \* var\(--ui-scale-inverse, 1\)\);")
CSS_COMMENT = re.compile(r"/\*.*?\*/", re.DOTALL)
SCREEN_UNIT = re.compile(r"(?<![\w.-])\d*\.?\d+v[hw]\b")


def _plain_units(text: str) -> list[str]:
    bare = CSS_COMMENT.sub(lambda m: "\n" * m.group().count("\n"), text)
    bare = DEFINITION.sub("", bare)
    return [
        f"{number}: {line.strip()[:120]}"
        for number, line in enumerate(bare.splitlines(), start=1)
        if SCREEN_UNIT.search(line)
    ]


def test_styles_use_the_units_that_know_the_page_scale() -> None:
    found = {
        path.name: lines
        for path in sorted((FRONTEND / "css").glob("*.css"))
        if path.name not in OWN_WINDOWS
        and (lines := _plain_units(path.read_text(encoding="utf-8")))
    }
    assert not found, (
        "Plain vh/vw ignore the page scale; use var(--ui-viewport-height), "
        f"calc(N * var(--ui-vh)) or their width counterparts: {found}"
    )


def test_styles_written_in_scripts_and_markup_use_them_too() -> None:
    files = [FRONTEND / "index.html", *sorted((FRONTEND / "js").rglob("*.js"))]
    found = {
        str(path.relative_to(FRONTEND)): lines
        for path in files
        if "vendor" not in path.parts
        and (lines := _plain_units(path.read_text(encoding="utf-8")))
    }
    assert not found, f"Plain vh/vw ignore the page scale: {found}"


def test_the_units_are_defined_once() -> None:
    styles = (FRONTEND / "css" / "ui-refresh.css").read_text(encoding="utf-8")
    assert len(DEFINITION.findall(styles)) == 2
    for name in (
        "--ui-viewport-height",
        "--ui-viewport-width",
        "--ui-viewport-below-nav",
    ):
        assert styles.count(f"    {name}: calc(") == 1, name
