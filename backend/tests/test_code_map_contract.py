"""Contract test: docs/CODE_MAP.md is exactly what the code gives today."""

from __future__ import annotations

import difflib
import importlib.util
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CODE_MAP = ROOT / "docs" / "CODE_MAP.md"
GENERATOR = ROOT / "scripts" / "generate_code_map.py"
REGENERATE = "python scripts/generate_code_map.py"


def _load_generator():
    spec = importlib.util.spec_from_file_location(
        "generate_code_map_for_test", GENERATOR
    )
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_code_map_matches_the_code() -> None:
    generator = _load_generator()
    assert CODE_MAP.is_file(), (
        f"docs/CODE_MAP.md is missing. Create it with: {REGENERATE}"
    )
    expected = generator.build_code_map()
    actual = generator.normalize(CODE_MAP.read_text(encoding="utf-8"))
    if actual == expected:
        return
    diff = list(
        difflib.unified_diff(
            actual.splitlines(),
            expected.splitlines(),
            "docs/CODE_MAP.md (committed)",
            "generated from the code now",
            lineterm="",
            n=0,
        )
    )
    shown = "\n".join(diff[:20]) + (
        f"\n... {len(diff) - 20} more diff lines" if len(diff) > 20 else ""
    )
    raise AssertionError(
        f"docs/CODE_MAP.md is out of date. Regenerate it with: {REGENERATE}\n{shown}"
    )


def test_code_map_generation_is_deterministic() -> None:
    generator = _load_generator()
    assert generator.build_code_map() == generator.build_code_map()
