"""The log file is what people attach to a bug report: no keys and no user text in it."""

from __future__ import annotations

import asyncio
import importlib
import logging

import httpx
import pytest

import log_privacy

KEY = "AIza-made-up-key"
WORDS = "long_hair%2C+blue_eyes"
PASSWORD = "hunter2"
OLD_LINES = (
    f'08:04:37 INFO [httpx] HTTP Request: POST https://generativelanguage.googleapis.com/v1beta/models/x?key={KEY} "HTTP/1.1 200 OK"\r\n'
    f'08:04:38 INFO [httpx] HTTP Request: GET https://api.mymemory.translated.net/get?q={WORDS}&langpair=en%7Czh "HTTP/1.1 200 OK"\r\n'
    f"08:04:38 WARNING [httpx] proxy socks5://me:{PASSWORD}@10.0.0.2:1080 and http://{PASSWORD}@ai.example/v1/models\r\n"
    "08:04:39 INFO [sd-image-sorter] 扫描完成: 12 张\r\n"
)


@pytest.fixture
def start_logging(monkeypatch, tmp_path):
    """The program's own logging set-up, writing into a temporary folder."""
    log_path = tmp_path / "backend.log"
    monkeypatch.setenv("SD_IMAGE_SORTER_LOG_FILE", "true")
    monkeypatch.setenv("SD_IMAGE_SORTER_LOG_FILE_PATH", str(log_path))
    root = logging.getLogger()
    before = list(root.handlers)

    def _start():
        import config
        import main

        importlib.reload(config)
        importlib.reload(main).configure_console_logging()
        return log_path

    yield _start
    for handler in [h for h in root.handlers if h not in before]:
        root.removeHandler(handler)
        handler.close()


def _written(log_path) -> str:
    for handler in logging.getLogger().handlers:
        handler.flush()
    return log_path.read_text(encoding="utf-8")


def test_a_request_is_logged_without_what_follows_the_question_mark(start_logging):
    log_path = start_logging()

    async def ask():
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _request: httpx.Response(200))) as client:
            await client.get(f"https://translate.example/get?q={WORDS}&key={KEY}")

    asyncio.run(ask())

    written = _written(log_path)
    assert "https://translate.example/get?***" in written  # still says who was asked
    assert WORDS not in written and KEY not in written


def test_an_address_inside_a_traceback_is_cut_short_too(start_logging):
    log_path = start_logging()

    try:
        raise RuntimeError(f"403 for url: https://files.example/model.onnx?signature={KEY}")
    except RuntimeError:
        logging.getLogger("sd-image-sorter.test").exception("Download failed")

    written = _written(log_path)
    assert "https://files.example/model.onnx?***" in written
    assert KEY not in written


def test_log_files_of_older_versions_are_cleaned_and_otherwise_untouched(start_logging, tmp_path):
    for name in ("backend.log", "backend.log.1"):
        (tmp_path / name).write_bytes(OLD_LINES.encode("utf-8") + b"\xff broken byte\r\n")

    start_logging()

    for name in ("backend.log", "backend.log.1"):
        left = (tmp_path / name).read_bytes()
        assert not any(secret.encode() in left for secret in (KEY, WORDS, PASSWORD))
        assert b"socks5://***@10.0.0.2:1080 and http://***@ai.example/v1/models" in left
        assert "08:04:39 INFO [sd-image-sorter] 扫描完成: 12 张\r\n".encode() + b"\xff broken byte\r\n" in left


def test_the_text_to_copy_for_a_bug_report_has_no_keys(monkeypatch, tmp_path):
    import app_diagnostics
    import config

    log_path = tmp_path / "backend.log"
    log_path.write_text(OLD_LINES, encoding="utf-8")
    monkeypatch.setattr(config, "LOG_FILE_PATH", str(log_path))

    text = app_diagnostics.build_support_diagnostics()["recent_log_text"]

    assert "generativelanguage.googleapis.com" in text
    assert not any(secret in text for secret in (KEY, WORDS, PASSWORD))


def test_cleaning_twice_changes_nothing():
    once = log_privacy.without_secrets(OLD_LINES)

    assert log_privacy.without_secrets(once) == once


@pytest.mark.parametrize("line", [
    "mail someone@example.com about https://github.com/a/b/issues/20",
    "GET https://cdn.example/npm/@scope/pkg@1.2.3/index.js",
    "opened C:/pictures/me@home/1.png",
])
def test_an_at_sign_elsewhere_is_no_login(line):
    assert log_privacy.without_secrets(line) == line
