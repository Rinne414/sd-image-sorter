#!/usr/bin/env python3
"""Generate docs/CODE_MAP.md: where things live, read from the code itself.

Standard library only, no model, no network. The output is sorted and carries
no timestamp, so the same tree always gives the same bytes.

    python scripts/generate_code_map.py            write docs/CODE_MAP.md
    python scripts/generate_code_map.py --check    exit 1 when the file is stale
"""

from __future__ import annotations

import argparse
import ast
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "docs" / "CODE_MAP.md"
REGENERATE_COMMAND = "python scripts/generate_code_map.py"

DESCRIPTION_LIMIT = 110
TEST_NAMES_SHOWN = 3
HTTP_VERBS = {"get", "post", "put", "patch", "delete"}
# Folders that are not source: caches, vendored code, translation tables.
SKIPPED_DIRS = {"__pycache__", "vendor", "lang", "node_modules"}
# backend/ folders that are not importable packages worth listing as modules.
BACKEND_ROOT_SKIPPED = {"tests", "venv", "routers", "services"}
RULE_ONLY = re.compile(r"^[\s=\-*#_/]*$")


def _clip(text: str) -> str:
    text = " ".join(text.split()).replace("|", "/")
    if len(text) <= DESCRIPTION_LIMIT:
        return text
    cut = text[: DESCRIPTION_LIMIT - 3].rsplit(" ", 1)[0]
    return cut + "..."


def _posix(path: Path) -> str:
    return path.relative_to(ROOT).as_posix()


def _read(path: Path) -> str:
    return path.read_text(encoding="utf-8-sig", errors="replace")


def python_docstring_line(path: Path) -> str:
    try:
        doc = ast.get_docstring(ast.parse(_read(path)))
    except SyntaxError:
        return ""
    for line in (doc or "").splitlines():
        if line.strip():
            return _clip(line)
    return ""


def _leading_comment_lines(text: str) -> list[str]:
    stripped = text.lstrip()
    if stripped.startswith("/*"):
        body = stripped[2:].split("*/", 1)[0]
        return [line.strip().lstrip("*").strip() for line in body.splitlines()]
    lines: list[str] = []
    for line in stripped.splitlines():
        if not line.startswith("//"):
            break
        lines.append(line[2:].strip())
    return lines


def web_comment_line(path: Path) -> str:
    for line in _leading_comment_lines(_read(path)):
        if line and not RULE_ONLY.match(line):
            return _clip(line)
    return ""


def _source_files(folder: Path, suffix: str) -> list[Path]:
    """Files of one folder (not its subfolders), `__init__.py` left out."""
    if not folder.is_dir():
        return []
    return sorted(
        (
            p
            for p in folder.iterdir()
            if p.is_file() and p.suffix == suffix and p.name != "__init__.py"
        ),
        key=lambda p: p.name,
    )


def _subfolders(folder: Path) -> list[Path]:
    if not folder.is_dir():
        return []
    return sorted(
        (
            p
            for p in folder.iterdir()
            if p.is_dir() and p.name not in SKIPPED_DIRS and not p.name.startswith(".")
        ),
        key=lambda p: p.name,
    )


def _walk_groups(folder: Path, suffix: str) -> list[Path]:
    """The folder and every subfolder below it that holds source files, sorted."""
    found = [folder] if _source_files(folder, suffix) else []
    for sub in _subfolders(folder):
        found.extend(_walk_groups(sub, suffix))
    return sorted(found, key=_posix)


class TestIndex:
    """Test files by name, so a module can point at the tests that cover it."""

    def __init__(self) -> None:
        backend_tests = ROOT / "backend" / "tests"
        self.backend = (
            sorted(p.name for p in backend_tests.glob("test_*.py"))
            if backend_tests.is_dir()
            else []
        )
        router_tests = backend_tests / "test_routers"
        self.router = (
            sorted(p.name for p in router_tests.glob("test_*.py"))
            if router_tests.is_dir()
            else []
        )
        specs = ROOT / "tests" / "e2e" / "specs"
        self.specs = (
            sorted(p.name for p in specs.glob("*.spec.ts")) if specs.is_dir() else []
        )

    def for_python(self, stem: str) -> str:
        names = [
            f"test_routers/{n}"
            for n in self.router
            if _matches(n, "test_" + stem, ".py")
        ] + [
            n
            for n in self.backend
            if _matches(n, "test_" + stem, ".py")
        ]
        return _list_names(names)

    def for_web(self, area: str) -> str:
        names = [n for n in self.specs if _matches(n, area, ".spec.ts")]
        return _list_names(names)


def _matches(filename: str, base: str, suffix: str) -> bool:
    if not filename.endswith(suffix):
        return False
    stem = filename[: -len(suffix)]
    return stem == base or stem.startswith(base + "_") or stem.startswith(base + "-")


def _list_names(names: list[str]) -> str:
    if not names:
        return ""
    shown = ", ".join(f"`{n}`" for n in names[:TEST_NAMES_SHOWN])
    extra = len(names) - TEST_NAMES_SHOWN
    return shown + (f" and {extra} more" if extra > 0 else "")


def _router_info(path: Path) -> tuple[list[str], int]:
    """URL prefixes of the APIRouter objects in a module, and its route count."""
    try:
        tree = ast.parse(_read(path))
    except SyntaxError:
        return [], 0
    prefixes: list[str] = []
    routes = 0
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and isinstance(node.value, ast.Call):
            func = node.value.func
            if getattr(func, "id", getattr(func, "attr", "")) == "APIRouter":
                prefix = ""
                for keyword in node.value.keywords:
                    if keyword.arg == "prefix" and isinstance(
                        keyword.value, ast.Constant
                    ):
                        prefix = str(keyword.value.value)
                prefixes.append(prefix or "/")
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            for deco in node.decorator_list:
                call = deco.func if isinstance(deco, ast.Call) else deco
                if isinstance(call, ast.Attribute) and call.attr in HTTP_VERBS:
                    routes += 1
    return sorted(set(prefixes)), routes


def _entry(name: str, description: str, tests: str = "") -> str:
    line = f"- `{name}`"
    if description:
        line += f": {description}"
    if tests:
        line += f" (tests: {tests})"
    return line


def section_backend_root(index: TestIndex) -> list[str]:
    backend = ROOT / "backend"
    lines = [
        "## Backend root (`backend/`)",
        "",
        "Single modules first (the `db_*` files are the SQLite layer behind `database.py`), then packages.",
        "",
    ]
    for path in _source_files(backend, ".py"):
        lines.append(
            _entry(path.name, python_docstring_line(path), index.for_python(path.stem))
        )
    packages = [
        p
        for p in _subfolders(backend)
        if p.name not in BACKEND_ROOT_SKIPPED and (p / "__init__.py").is_file()
    ]
    lines += ["", "Packages:", ""]
    for pkg in packages:
        count = len(_source_files(pkg, ".py"))
        description = python_docstring_line(pkg / "__init__.py")
        label = f"{count} modules" + (f"; {description}" if description else "")
        lines.append(_entry(pkg.name + "/", label, index.for_python(pkg.name)))
    return lines


def section_routers(index: TestIndex) -> list[str]:
    routers = ROOT / "backend" / "routers"
    lines = [
        "## Routers (`backend/routers/`)",
        "",
        "Format: module, URL prefix, number of route handlers. A module with no prefix of its own is a helper "
        "(request models, shared code) or adds routes to another module's router. "
        "Mounting order is in `backend/main.py`.",
        "",
    ]
    for group in _walk_groups(routers, ".py"):
        if group != routers:
            lines += [
                "",
                f"`{_posix(group)}/`: {python_docstring_line(group / '__init__.py')}".rstrip(
                    ": "
                ),
                "",
            ]
        for path in _source_files(group, ".py"):
            prefixes, routes = _router_info(path)
            where = ", ".join(f"`{p}`" for p in prefixes) if prefixes else "no prefix of its own"
            routed = f", {routes} route" + ("" if routes == 1 else "s") if routes else ""
            description = python_docstring_line(path)
            tests = index.for_python(path.stem) if group == routers else ""
            head = f"{where}{routed}" + (f"; {description}" if description else "")
            lines.append(_entry(path.name, head, tests))
    return lines


def section_services(index: TestIndex) -> list[str]:
    services = ROOT / "backend" / "services"
    lines = [
        "## Services (`backend/services/`)",
        "",
        "Business logic between the routers and the database. Several top-level modules are facades "
        "over the package of the same name (`image_service.py` over `image/`, `sorting_service.py` over `sorting/`).",
    ]
    for group in _walk_groups(services, ".py"):
        title = _posix(group) + "/"
        pkg_doc = (
            python_docstring_line(group / "__init__.py") if group != services else ""
        )
        lines += ["", f"### `{title}`" + (f": {pkg_doc}" if pkg_doc else ""), ""]
        for path in _source_files(group, ".py"):
            lines.append(
                _entry(
                    path.name, python_docstring_line(path), index.for_python(path.stem)
                )
            )
    return lines


def _web_area(group: Path) -> str:
    """The name e2e specs use for a folder: its own name, `modules/x` becomes `x`."""
    return group.name


def section_frontend_js(index: TestIndex) -> list[str]:
    js = ROOT / "frontend" / "js"
    lines = [
        "## Frontend JavaScript (`frontend/js/`)",
        "",
        "Classic scripts loaded by `frontend/index.html`: no bundler, one shared global scope, load order is the "
        "order of the script tags. `vendor/` (third-party) and `lang/` (translation tables) are not listed. "
        "A `tests` entry means Playwright specs in `tests/e2e/specs/` whose file name starts with the folder name.",
    ]
    for group in _walk_groups(js, ".js"):
        title = _posix(group) + "/"
        tests = index.for_web(_web_area(group)) if group != js else ""
        lines += ["", f"### `{title}`" + (f" (tests: {tests})" if tests else ""), ""]
        for path in _source_files(group, ".js"):
            lines.append(_entry(path.name, web_comment_line(path)))
    return lines


def section_frontend_css() -> list[str]:
    css = ROOT / "frontend" / "css"
    lines = [
        "## Frontend CSS (`frontend/css/`)",
        "",
        "`tokens.css` loads last and owns the palette; the order is set by the link tags in `frontend/index.html`.",
        "",
    ]
    for path in _source_files(css, ".css"):
        lines.append(_entry(path.name, web_comment_line(path)))
    return lines


def section_tests() -> list[str]:
    backend_tests = ROOT / "backend" / "tests"
    router_tests = backend_tests / "test_routers"
    specs = ROOT / "tests" / "e2e" / "specs"
    desktop_tests = ROOT / "desktop" / "test"

    def count(folder: Path, pattern: str) -> int:
        return len(list(folder.glob(pattern))) if folder.is_dir() else 0

    return [
        "## Where tests live",
        "",
        f"- `backend/tests/test_*.py`: {count(backend_tests, 'test_*.py')} pytest files, flat, named after the module or the rule they pin "
        "(`*_pins.py` pin a facade's names; `test_*_contract.py` and `test_public_docs_contract.py` pin docs and release files).",
        f"- `backend/tests/test_routers/`: {count(router_tests, 'test_*.py')} pytest files that call one router through the app.",
        f"- `tests/e2e/specs/*.spec.ts`: {count(specs, '*.spec.ts')} Playwright specs, named after the feature; run with `tests/e2e`'s own `package.json`.",
        f"- `desktop/test/`: {count(desktop_tests, '*')} files for the Electron shell.",
        "- `tests/e2e-smoke.js`: one quick browser smoke run.",
        "- Full gate: `python scripts/run_ci.py`. A focused backend run: `python -m pytest backend/tests/<file> -q`.",
    ]


def build_code_map() -> str:
    index = TestIndex()
    parts = [
        [
            "# Code map",
            "",
            f"Generated from the code by `{REGENERATE_COMMAND}`. Do not edit by hand: change the code, "
            f"then run that command. A backend test fails while this file is out of date.",
            "",
            "Descriptions are the first line of each module's docstring or leading comment, so a wrong "
            "line here means the file's own header should be fixed.",
            "",
            "`(tests: ...)` lists test files matched by name: backend names are relative to "
            "`backend/tests/`, frontend ones to `tests/e2e/specs/`.",
        ],
        section_backend_root(index),
        section_routers(index),
        section_services(index),
        section_frontend_js(index),
        section_frontend_css(),
        section_tests(),
    ]
    return "\n\n".join("\n".join(part) for part in parts) + "\n"


def normalize(text: str) -> str:
    return text.replace("\r\n", "\n").replace("\r", "\n")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--check",
        action="store_true",
        help="exit 1 when docs/CODE_MAP.md is out of date",
    )
    args = parser.parse_args(argv)
    expected = build_code_map()
    if args.check:
        current = (
            normalize(OUTPUT.read_text(encoding="utf-8")) if OUTPUT.is_file() else ""
        )
        if current == expected:
            return 0
        print(
            f"docs/CODE_MAP.md is out of date. Regenerate it with: {REGENERATE_COMMAND}",
            file=sys.stderr,
        )
        return 1
    OUTPUT.write_bytes(expected.encode("utf-8"))
    print(f"wrote {_posix(OUTPUT)} ({len(expected.splitlines())} lines)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
