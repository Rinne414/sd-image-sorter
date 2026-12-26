"""A refusal the user can meet is Chinese in the Chinese interface.

The server words most refusals in English only (``HTTPException(detail="...")``).
The Chinese page used to show them as they came. ``refusals-zh.js`` holds the
Chinese sentences; here every refusal in the source is given to the page's own
code and must come back in Chinese, except the ones only a wrong caller of the
API can get.
"""

from __future__ import annotations

import ast
import json
import re
import shutil
import subprocess
from functools import lru_cache
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[2]
BACKEND = REPO / "backend"
JS = REPO / "frontend" / "js"
PAGE_FILES = [
    "lang/en.js",
    "lang/zh-CN.js",
    "i18n.js",
    "api-error-text.js",
    "modules/utils/refusals-zh.js",
    "modules/utils/errors.js",
]
FILLED = "X7"

# Rules of the API that the page itself always keeps: no person can break them.
CALLER_FILES = {
    "artifacts.py",  # which export options go together; the page offers no others
    "edit_mask_geometry.py",
    "dataset_review_service.py",
}
CALLER_RULE = re.compile(
    r"must be|must (?:have|contain|not)|cannot be greater|\brequires?\b|is required|required for|needs an? |needs image|"
    r"limited to|exceeds|payload|^Invalid (?:\w+[ _])*(?:token|action|operation|mode|scope|value|geometry|inline|cached|edit mask)|"
    r"[a-z]+_[a-z]+|^Unsupported scope|is not UTF-8|is not valid JSON|Unknown auto-mask|"
    r"^Only this program's own page|random sort cannot",
)


def _text(node: ast.expr | None) -> str | None:
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if isinstance(node, ast.JoinedStr):
        return "".join(
            str(part.value) if isinstance(part, ast.Constant) else FILLED
            for part in node.values
        )
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Add):
        left, right = _text(node.left), _text(node.right)
        return (left or FILLED) + (right or FILLED) if left or right else None
    if isinstance(node, ast.BoolOp):
        return next((said for part in reversed(node.values) if (said := _text(part))), None)
    return None


def _sources() -> list[tuple[Path, ast.Module]]:
    return [
        (path, ast.parse(path.read_text(encoding="utf-8")))
        for path in sorted(BACKEND.rglob("*.py"))
        if not {"venv", "tests", "__pycache__"} & set(path.relative_to(BACKEND).parts)
    ]


@lru_cache(maxsize=1)
def _refusals() -> list[dict[str, str | None]]:
    rows = []
    for path, tree in _sources():
        for node in ast.walk(tree):
            if not isinstance(node, ast.Call):
                continue
            if getattr(node.func, "id", getattr(node.func, "attr", "")) != "HTTPException":
                continue
            detail = next((word.value for word in node.keywords if word.arg == "detail"), None)
            detail = detail or (node.args[1] if len(node.args) > 1 else None)
            code = None
            if isinstance(detail, ast.Dict):
                parts = {getattr(key, "value", None): value for key, value in zip(detail.keys, detail.values)}
                code = _text(parts.get("code"))
                detail = parts.get("message") or parts.get("error")
            said = _text(detail)
            if said and said.strip(f"{FILLED}: "):
                rows.append({"where": f"{path.name}:{node.lineno}", "file": path.name, "code": code, "text": said})
    return rows


SCRIPT = r"""
const vm = require('vm');
const fs = require('fs');
const input = JSON.parse(fs.readFileSync(0, 'utf8'));
const window = { addEventListener() {} };
const context = { window, document: { addEventListener() {} }, console };
vm.createContext(context);
for (const file of input.files) vm.runInContext(fs.readFileSync(file, 'utf8'), context);
window.I18n.translations = { en: window.I18nLang_en, 'zh-CN': window.I18nLang_zhCN };
const errorOf = vm.runInContext('(text) => new Error(text)', context);
const say = (row) => {
  const coded = row.code ? window.apiErrorText({ code: row.code, message: row.text }, '') : '';
  return coded && coded !== row.text ? coded : window.formatUserError(errorOf(row.text));
};
window.I18n.currentLang = 'zh-CN';
const zh = input.rows.map(say);
const raw = input.rows.map((row) => window.apiErrorText({ code: row.code, error: row.text }, ''));
window.I18n.currentLang = 'en';
process.stdout.write(JSON.stringify({ zh, raw, en: input.rows.map(say) }));
"""


def _on_the_page(rows: list[dict[str, str | None]]) -> dict[str, list[str]]:
    done = subprocess.run(
        ["node", "-e", SCRIPT],
        input=json.dumps({"files": [str(JS / name) for name in PAGE_FILES], "rows": rows}),
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=False,
    )
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


def _is_chinese(text: str) -> bool:
    return bool(re.search(r"[\u4e00-\u9fff]", text))


@pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")
def test_every_refusal_a_person_can_meet_is_chinese_in_the_chinese_interface():
    rows = [
        row
        for row in _refusals()
        if row["file"] not in CALLER_FILES and not CALLER_RULE.search(row["text"])
    ]
    assert len(rows) > 150, "the refusals were not found, so nothing was checked"
    page = _on_the_page(rows)
    english = [
        f"{row['where']} {row['text']}"
        for row, said, raw in zip(rows, page["zh"], page["raw"])
        if not _is_chinese(said) or not _is_chinese(raw)
    ]
    assert english == [], "\n".join(english)


@pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")
def test_a_refusal_shown_as_it_came_is_chinese_too_and_names_are_kept():
    rows = [
        {"code": None, "text": text}
        for text in ("Collection not found", "Tag set 'summer / 夏' not found", "Invalid regex: missing ) at 3", "Something new")
    ]
    page = _on_the_page(rows)
    assert page["raw"] == ["找不到这个合集。", "找不到标签集“summer / 夏”。", "正则表达式不对：missing ) at 3", "Something new"]
    assert page["en"][0] == "Collection not found"


@pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")
def test_why_a_folder_cannot_be_used_and_an_answer_without_a_reason_are_chinese_too():
    checks = ast.parse((BACKEND / "utils" / "path_validation.py").read_text(encoding="utf-8"))
    folder = {
        said
        for node in ast.walk(checks)
        if isinstance(node, ast.Return) and isinstance(node.value, ast.Tuple)
        if (said := _text(node.value.elts[-1])) and not said.startswith("Invalid base directory")
    }
    helpers = (JS / "app" / "gallery-filter-helpers.js").read_text(encoding="utf-8")
    plain = re.findall(r"^\s+\d{3}: '([^']+)',", helpers, re.M)
    assert len(folder) >= 10 and len(plain) >= 8
    texts = sorted(folder) + plain + ["Internal server error", "Invalid request parameters", "Request failed (418). Please try again."]
    said = _on_the_page([{"code": None, "text": text} for text in texts])["raw"]
    assert [text for text, one in zip(texts, said) if not _is_chinese(one)] == []


def _said_in(path: Path, function: str | None = None) -> set[str]:
    """What the jobs of this file say while they run, or what one function answers."""
    tree = ast.parse(path.read_text(encoding="utf-8"))
    if function:
        tree = next(node for node in ast.walk(tree) if isinstance(node, ast.FunctionDef) and node.name == function)
        found = [node.value for node in ast.walk(tree) if isinstance(node, ast.Return)]
    else:
        found = [word.value for node in ast.walk(tree) if isinstance(node, ast.Call) for word in node.keywords if word.arg == "message"]
    return {said for node in found if (said := _text(node))}


@pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")
def test_a_running_job_and_the_check_for_updates_are_chinese_too():
    jobs = _said_in(BACKEND / "services" / "duplicate_group_service.py") | _said_in(BACKEND / "routers" / "masks.py")
    update = _said_in(BACKEND / "services" / "update_service_channel.py", "_format_update_error")
    assert len(jobs) >= 11 and len(update) == 3
    texts = sorted(jobs | update)
    said = _on_the_page([{"code": None, "text": text} for text in texts])["raw"]
    assert [text for text, one in zip(texts, said) if not _is_chinese(one)] == []


@pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")
def test_what_is_only_for_the_log_is_left_out_of_the_sentence():
    rows = [
        {"code": None, "text": text}
        for text in (
            "Failed to open folder: [WinError 5] Access is denied: 'D:\\\\pictures'",
            "Failed to open folder: OSError at C:\\\\x\\\\y.py",
        )
    ]
    assert _on_the_page(rows)["raw"] == ["没能打开文件夹：没有权限读写这个文件或文件夹。", "没能打开文件夹。"]


def test_no_chinese_sentence_is_left_for_a_refusal_nobody_sends():
    table = (JS / "modules/utils/refusals-zh.js").read_text(encoding="utf-8")
    english = [one.replace("\\'", "'") for one in re.findall(r"^\s{8}'((?:[^'\\]|\\.)*)': '", table, re.M)]
    assert len(english) > 100
    known = {re.sub(r"\$\d", FILLED, one).lower() for one in english}
    helpers = (JS / "app" / "gallery-filter-helpers.js").read_text(encoding="utf-8")
    sent = {
        said.lower()
        for _path, tree in _sources()
        for node in ast.walk(tree)
        if isinstance(node, (ast.Constant, ast.JoinedStr, ast.BinOp)) and (said := _text(node))
    }
    sent |= {one.lower() for one in re.findall(r"^\s+\d{3}: '([^']+)',", helpers, re.M)}
    assert sorted(known - sent - {f"request failed ({FILLED.lower()}). please try again."}) == []
