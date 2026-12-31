"""A text that tells people to press "Some name" names a control that is really called so.

"Click Prepare / Download" stood in a hundred messages while the button said "Set Up Now".
"""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
HARNESS = Path(__file__).with_name("named_buttons_harness.cjs")

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node is required")

# In quotation marks, and not a control of this program.
NOT_OURS = {
    # examples of what people may write
    "high-score NAI portraits",
    "webui leftovers to archive",
    "高分 NAI 立绘",
    "WebUI 待归档",
    # controls of the browser, and of the browser extension
    "后退",
    "开发者模式",
    "加载已解压的扩展程序",
    "临时载入附加组件",
    "与程序配对",
    "Pair with the program",
    "保存到 SD Image Sorter",
    "Save to SD Image Sorter",
    # parts of a file
    "service_account",
    "description",
    "repeats_触发词",
    # how an axis of the map, a level or a mistake is described
    "more like the left or the right",
    "更像左栏还是右栏",
    "认错人",
    "图片选错了",
    # three buttons beside each other
    "当前 / 已选 / 全部",
}


def test_every_name_in_quotation_marks_is_on_a_control() -> None:
    answer = subprocess.run(
        ["node", str(HARNESS)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
        timeout=60,
    )
    lost = [
        f"{one['where']}: {one['name']}"
        for one in json.loads(answer.stdout)
        if one["name"] not in NOT_OURS
    ]
    assert not lost, "nothing in the program is called so: " + "; ".join(lost)


def test_the_button_that_gets_a_model_is_called_what_the_messages_call_it() -> None:
    """The backend's messages name it as well, always in English."""
    english = (ROOT / "frontend" / "js" / "lang" / "en.js").read_text(encoding="utf-8")
    assert "'models.prepare': 'Prepare / Download'," in english
