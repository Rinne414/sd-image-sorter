"""The page asks before a large download and says how large it is: that number has to be the real one."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from tagger_models import TAGGER_MODELS

PAGE = Path(__file__).resolve().parents[2] / "frontend" / "js" / "app" / "ensure-model.js"
MB = 1024 * 1024


def _said() -> tuple[dict[str, float], float]:
    source = PAGE.read_text(encoding="utf-8")
    table, other = re.search(r"const wd14DownloadMb = \{(.*?)\}\[name\] \|\| (\d+);", source, re.S).groups()
    sizes = {}
    for name, factors in re.findall(r"'([^']+)': ([\d. *]+)", table):
        size = 1.0
        for factor in factors.split("*"):
            size *= float(factor)
        sizes[name] = size
    return sizes, float(other)


def _real_mb(model: dict) -> float:
    pins = (model.get("external_data_pins") or {}).values()
    return (model["size_bytes"] + sum(pin["size_bytes"] for pin in pins)) / MB


@pytest.mark.parametrize(
    "name",
    [name for name, model in TAGGER_MODELS.items() if model.get("size_bytes") and not model.get("runtime_backend")],
)
def test_the_page_says_the_real_size_of_a_tagger(name: str) -> None:
    sizes, other = _said()
    said = sizes.get(name, other)
    assert said == pytest.approx(_real_mb(TAGGER_MODELS[name]), rel=0.1), (
        f"{name}: put its size in MB into wd14DownloadMb of {PAGE.name}"
    )


def test_every_size_belongs_to_a_tagger_of_the_program() -> None:
    assert set(_said()[0]) <= set(TAGGER_MODELS)
