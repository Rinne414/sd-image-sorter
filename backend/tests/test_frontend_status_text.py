"""The localised failure sentences are concrete and actionable, in zh and en.

Runs the real frontend builders (and the real ``formatUserError``) under node.
``formatUserError`` is meant for raw exception text: it replaces anything with
a path by "an unexpected error occurred" and anything mentioning ONNX / CUDA
by unrelated setup advice. Our own sentences must therefore never go through it.
"""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

HARNESS = Path(__file__).with_name("frontend_status_text_harness.cjs")

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node is required")

PATH = "L:\\Pics"
GENERIC_ZH = ("发生了未预期的错误", "还没准备好")
GENERIC_EN = ("unexpected error", "not ready yet")


def _run(lang: str, cases: list[dict]) -> list[dict]:
    done = subprocess.run(
        ["node", str(HARNESS), lang, json.dumps(cases)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=60,
    )
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


def _scan(code: str, **args) -> dict:
    return {
        "fn": "scanStatusText",
        "progress": {
            "message_key": "error",
            "message_detail": "English text of the error",
            "message_detail_code": code,
            "message_detail_args": args,
        },
    }


def _gpu(key: str, reason_key: str) -> dict:
    return {
        "fn": "tagStatusText",
        "progress": {"message_key": key, "message_args": {"reason_key": reason_key}},
    }


@pytest.mark.parametrize(
    "lang, must_contain, generic",
    [
        ("zh-CN", ["导入失败", PATH, "数据库", "重新扫描"], GENERIC_ZH),
        (
            "en",
            ["Import failed", PATH, "database", "scan this folder again"],
            GENERIC_EN,
        ),
    ],
)
def test_library_root_write_failure_says_what_to_do(lang, must_contain, generic):
    [result] = _run(lang, [_scan("library_root_persist_failed", path=PATH)])

    for part in must_contain:
        assert part in result["text"], result["text"]
    assert not any(word in result["text"] for word in generic)


@pytest.mark.parametrize(
    "lang, must_contain",
    [
        ("zh-CN", ["无法打开文件夹", PATH, "Access is denied", "权限"]),
        ("en", ["Cannot open the folder", PATH, "Access is denied", "permission"]),
    ],
)
def test_inaccessible_root_names_the_folder_and_the_reason(lang, must_contain):
    [result] = _run(
        lang, [_scan("scan_root_inaccessible", path=PATH, reason="Access is denied")]
    )

    for part in must_contain:
        assert part in result["text"], result["text"]


def test_a_scan_error_without_a_code_shows_the_backend_sentence_as_written():
    [result] = _run("zh-CN", [_scan("")])

    assert result["text"].endswith("English text of the error")


def test_an_unexpected_error_shows_only_the_generic_failure():
    [result] = _run(
        "zh-CN",
        [{"fn": "scanStatusText", "progress": {"message_key": "error"}}],
    )

    assert result["text"] == "导入失败"


@pytest.mark.parametrize(
    "lang, reason_key, must_contain",
    [
        (
            "zh-CN",
            "no_gpu_provider",
            ["GPU 载入失败，改用 CPU 继续", "不支持用显卡"],
        ),
        ("zh-CN", "cuda_unavailable", ["CUDA", "CPU 版 PyTorch"]),
        ("en", "no_gpu_provider", ["Continuing on CPU", "cannot use the graphics card"]),
        ("en", "cuda_unavailable", ["CUDA is unavailable"]),
    ],
)
def test_gpu_fallback_gives_the_concrete_reason(lang, reason_key, must_contain):
    [result] = _run(lang, [_gpu("gpu_load_failed", reason_key)])

    for part in must_contain:
        assert part in result["text"], result["text"]
    assert not any(word in result["text"] for word in GENERIC_ZH + GENERIC_EN)


def test_gpu_inference_fallback_does_not_repeat_its_generic_reason():
    zh, en = (
        _run(lang, [_gpu("gpu_inference_failed", "inference_failed")])[0]["text"]
        for lang in ("zh-CN", "en")
    )

    assert zh == "GPU 推理失败，改用 CPU 继续..."
    assert en == "GPU inference failed. Continuing on CPU..."


def test_the_raw_formatter_would_have_hidden_these_causes():
    """Documents why the builders must not call it (the reviewer's probe)."""
    [probe] = _run(
        "zh-CN",
        [
            {
                "fn": "scanStatusText",
                "progress": {"message_key": "error"},
                "raw": "The ONNX runtime has no GPU provider on this machine.",
            }
        ],
    )

    assert "GPU provider" not in probe["formatted"]


def test_an_unknown_reason_key_falls_back_to_the_plain_sentence():
    [result] = _run("zh-CN", [_gpu("gpu_load_failed", "something_new")])

    assert result["text"] == "GPU 载入失败，改用 CPU 继续。"


def _cpu_short(code: str) -> dict:
    return {
        "fn": "tagStatusText",
        "progress": {
            "status": "error",
            "message": "English fallback sentence",
            "message_key": "cpu_memory_short",
            "message_args": {
                "code": code,
                "model": "pixai-tagger-v1.0",
                "need_gb": "6",
                "free_gb": "3.1",
            },
        },
    }


@pytest.mark.parametrize(
    "lang, code, must_contain",
    [
        ("zh-CN", "tagger_cpu_memory_short_gpu_busy", ("打标已停止", "另一个程序占着", "6 GB", "3.1 GB", "ComfyUI")),
        ("zh-CN", "tagger_cpu_memory_short_gpu_stopped", ("打标已停止", "已经打好的标签都保留了", "6 GB")),
        ("zh-CN", "tagger_cpu_memory_short", ("pixai-tagger-v1.0 用 CPU 跑需要约 6 GB",)),
        ("en", "tagger_cpu_memory_short_gpu_busy", ("Tagging stopped", "Another program is using", "6 GB", "3.1 GB")),
        ("en", "tagger_cpu_memory_short_gpu_start_failed", ("The GPU could not start pixai-tagger-v1.0",)),
    ],
)
def test_the_cpu_memory_refusal_is_said_in_the_ui_language(lang, code, must_contain):
    """The refusal names the model, the memory it needs and has, and what to do;
    it never falls back to the English sentence or to generic advice."""
    [result] = _run(lang, [_cpu_short(code)])

    for fragment in must_contain:
        assert fragment in result["text"]
    assert "English fallback sentence" not in result["text"]
    assert "{" not in result["text"]


def test_an_unknown_refusal_code_shows_the_backend_sentence():
    [result] = _run("zh-CN", [_cpu_short("tagger_cpu_memory_short_new_cause")])

    assert result["text"] == "打标已停止：English fallback sentence"
