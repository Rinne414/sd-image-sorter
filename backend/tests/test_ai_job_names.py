"""Every AI job of the server has a name in plain words for the screen.

The server names its jobs for the log ("clip-text-inference"). The busy sign and the message of a
refused request showed exactly that, and the browser test made up nicer names, so nobody noticed.
"""

from __future__ import annotations

import ast
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CALLS = {"exclusive_ai_runtime", "acquire_ai_runtime"}
# Not a job of its own: the guard passes on what it was given.
PASSED_ON = "ai_runtime_guard.py"


def _beginning(node: ast.expr) -> str:
    """The fixed beginning of a text; "" when it begins with something that changes."""
    if isinstance(node, ast.JoinedStr):
        node = node.values[0]
    return node.value if isinstance(node, ast.Constant) and isinstance(node.value, str) else ""


def _names_of_the_server() -> set[str]:
    names = set()
    for path in (ROOT / "backend").rglob("*.py"):
        if {"tests", "venv", "site-packages"} & set(path.parts):
            continue
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if not isinstance(node, ast.Call):
                continue
            called = getattr(node.func, "id", None) or getattr(node.func, "attr", None)
            if called in CALLS and node.args and not (path.name == PASSED_ON and not _beginning(node.args[0])):
                names.add(_beginning(node.args[0]))
    # Written with the constant in front of it (model_residency.py).
    from model_residency import RELEASE_LEASE_PREFIX

    return (names - {""}) | {RELEASE_LEASE_PREFIX}


def test_every_job_has_words_for_the_screen() -> None:
    source = (ROOT / "frontend/js/modules/ai-busy.js").read_text(encoding="utf-8")
    known = re.findall(r"^\s+\['([^']+)', 'aiBusy\.job\w+', '[^']+'\],$", source, re.MULTILINE)
    names = _names_of_the_server()

    assert len(names) > 30 and len(known) > 20
    missing = sorted(name for name in names if not any(name.startswith(each) for each in known))
    assert not missing, f"no line in NAMES of frontend/js/modules/ai-busy.js for: {missing}"
