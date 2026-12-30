"""What the server calls something for itself never stands on the screen, and the program has one name.

The server names its jobs for the log ("clip-text-inference") and the ways to find a model for the
parser ("nai_comment"). Both were shown as they are; the browser test of the busy sign made up nicer
names, so nobody noticed.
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


def test_every_way_to_find_the_model_has_words_for_the_screen() -> None:
    parser = "\n".join(path.read_text(encoding="utf-8") for path in (ROOT / "backend/metadata_parser").rglob("*.py"))
    ways = set(re.findall(r"""source(?:_mode)?["']?\s*[=:]\s*["']([a-z_]+)["']""", parser)) - {"inpaint"}
    words = (ROOT / "frontend/js/modules/utils/model-source.js").read_text(encoding="utf-8")
    programs = re.findall(r"^\s+\['([a-z_]+)', '[^']+'\],$", words, re.MULTILINE)
    named = re.findall(r"^\s+([a-z_]+): \['modelSource\.", words, re.MULTILINE)

    assert len(ways) > 10 and len(programs) > 8 and len(named) > 4
    missing = sorted(way for way in ways if way not in named and not way.startswith(tuple(programs)))
    assert not missing, f"no words in modules/utils/model-source.js for: {missing}"


def test_the_program_has_one_name_in_chinese() -> None:
    """It is \u7a0b\u5e8f: not \u8f6f\u4ef6, not \u5e94\u7528 (that word is only the verb "apply")."""
    pack = (ROOT / "frontend/js/lang/zh-CN.js").read_text(encoding="utf-8")
    texts = re.findall(r"^\s*'([\w.-]+)'\s*:\s*['\"](.*)['\"],?\s*$", pack, re.MULTILINE)
    # Chat programs, virus scanners, a package manager, "some programs": other people's software.
    others = re.compile("\u804a\u5929\u8f6f\u4ef6|\u6740\u6bd2\u8f6f\u4ef6|\u8f6f\u4ef6\u5305|\u90e8\u5206\u8f6f\u4ef6")
    other_name = re.compile(
        "\u8f6f\u4ef6|(?:\u91cd\u542f|\u5173\u95ed|\u6253\u5f00|\u9000\u51fa)\u5e94\u7528|"
        "\u5e94\u7528(?:\u6b63\u5728|\u81ea\u5df1|\u4f1a|\u91cc|\u4e0d\u662f|\u63d0\u793a|\u7a0b\u5e8f)"
    )

    assert len(texts) > 5000
    assert [key for key, text in texts if other_name.search(others.sub("", text))] == []
