"""Words out of a picture can never run as code in the program's page.

A LoRA named ``x" onmouseover="...`` (any picture from the internet can carry
one) became a handler of its label on the Read Image page, because two scripts
escaped texts in a way that leaves quotes as they are. Two locks since
2026-12-24: every script uses the shared ``escapeHtml``, and the page tells the
browser to run the program's own script files only.
"""

from __future__ import annotations

import base64
import hashlib
import re
from pathlib import Path

import pytest

import app_static

FRONTEND = Path(__file__).resolve().parents[2] / "frontend"
HANDLER_IN_MARKUP = re.compile(r"""<[a-zA-Z][^<>]*?\son[a-z]+\s*=\s*["'\\]""")
OWN_ESCAPING = re.compile(r"\.textContent\s*=[^;]+;\s*return\s+\w+\.innerHTML")


def scripts() -> list[Path]:
    return [
        path for path in (FRONTEND / "js").rglob("*.js") if "vendor" not in path.parts
    ]


def test_the_page_only_allows_the_programs_own_script_files():
    page = app_static.serve_frontend_index(
        frontend_path=str(FRONTEND), app_version="1.0.0"
    )
    policy = page.headers["content-security-policy"]

    rules = dict(rule.strip().split(" ", 1) for rule in policy.split(";"))
    assert rules["object-src"] == "'none'"
    assert rules["base-uri"] == "'none'"
    allowed = rules["script-src"].split()
    assert "'self'" in allowed
    assert not [
        word
        for word in allowed
        if "unsafe" in word or word in ("*", "http:", "https:", "data:")
    ]
    # What stands in the page itself is allowed by the digest of its text.
    inline = re.findall(
        r"<script(?![^>]*\ssrc=)[^>]*>(.*?)</script>",
        page.body.decode("utf-8"),
        re.DOTALL,
    )
    digests = {
        f"'sha256-{base64.b64encode(hashlib.sha256(text.encode()).digest()).decode()}'"
        for text in inline
    }
    assert digests == {word for word in allowed if word.startswith("'sha256-")}


@pytest.mark.parametrize(
    "path", [FRONTEND / "index.html", *scripts()], ids=lambda path: path.name
)
def test_no_markup_carries_a_handler(path: Path):
    """The browser refuses ``onclick="..."``: use addEventListener."""
    found = HANDLER_IN_MARKUP.findall(path.read_text(encoding="utf-8"))
    assert found == [], (
        f"{path.relative_to(FRONTEND)}: a handler in the markup never runs, use addEventListener"
    )


def test_every_script_escapes_with_the_shared_helper():
    """Text -> innerHTML leaves quotes as they are; window.escapeHtml does not."""
    own = [
        str(path.relative_to(FRONTEND))
        for path in scripts()
        if OWN_ESCAPING.search(path.read_text(encoding="utf-8"))
    ]
    assert own == [], "use window.escapeHtml: this way of escaping lets quotes through"
