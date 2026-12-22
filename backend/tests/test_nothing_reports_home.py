"""The README says there is no telemetry. That has to hold for the libraries the program loads, too.

Three of them report usage unless told not to: ultralytics (Google Analytics, with an
id made from this computer's network card), huggingface_hub and the official Windows
build of ONNX Runtime. And a web address must never make the program open a file on
another computer: Windows would introduce itself there with the user's sign-in.
"""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

import runtime_env

BACKEND = Path(__file__).resolve().parents[1]


def _fresh_python(code: str, **extra_env: str) -> str:
    """Run code in a new process: the libraries read their switches once, when they load."""
    env = {k: v for k, v in os.environ.items() if k not in runtime_env.USAGE_REPORT_SWITCHES}
    env.update(extra_env, PYTHONPATH=str(BACKEND))
    done = subprocess.run(
        [sys.executable, "-c", code], capture_output=True, text=True, env=env, cwd=BACKEND, timeout=180
    )
    assert done.returncode == 0, done.stderr[-2000:]
    return done.stdout.strip().splitlines()[-1]


def test_starting_the_program_switches_every_report_off():
    printed = _fresh_python(
        "import os, runtime_env\n"
        "print(all(os.environ.get(k) == v for k, v in runtime_env.USAGE_REPORT_SWITCHES.items()))"
    )

    assert printed == "True"


def test_a_switch_the_user_set_stays_as_it_is():
    assert _fresh_python("import os, runtime_env; print(os.environ['YOLO_OFFLINE'])", YOLO_OFFLINE="false") == "false"


def test_the_detector_library_sends_nothing():
    pytest.importorskip("ultralytics")

    printed = _fresh_python(
        "import runtime_env\nfrom ultralytics.utils.events import events\nprint(events.enabled)"
    )

    assert printed == "False"


def test_every_place_that_loads_the_detector_library_switches_it_off_first():
    loaders = [
        path
        for path in BACKEND.rglob("*.py")
        if not {"venv", "tests"} & set(path.relative_to(BACKEND).parts)
        and "from ultralytics import" in path.read_text(encoding="utf-8")
    ]

    assert loaders
    for path in loaders:
        before = path.read_text(encoding="utf-8").split("from ultralytics import")[0].splitlines()
        assert any("import runtime_env" in line for line in before[-4:]), path.name


def test_the_model_download_library_sends_nothing():
    printed = _fresh_python("import runtime_env\nfrom huggingface_hub import constants\nprint(constants.HF_HUB_DISABLE_TELEMETRY)")

    assert printed == "True"


def test_onnx_runtime_events_are_switched_off(monkeypatch):
    calls: list[str] = []
    fake = SimpleNamespace(
        set_default_logger_severity=lambda _level: calls.append("log"),
        disable_telemetry_events=lambda: calls.append("events off"),
    )
    monkeypatch.setitem(sys.modules, "onnxruntime", fake)
    monkeypatch.setattr(runtime_env.sys, "platform", "linux")
    monkeypatch.setattr(runtime_env, "_prepared", False)

    runtime_env.prepare_onnxruntime_environment()

    assert "events off" in calls


# A web address never leads to another computer's files ---------------------------


@pytest.fixture
def network_paths_touched(monkeypatch):
    """Record, and answer locally, every look at a network path (nothing is contacted)."""
    touched: list[str] = []

    def watch(module, name, answer):
        real = getattr(module, name)

        def spy(path, *args, **kwargs):
            text = os.fsdecode(path) if not isinstance(path, int) else ""
            if text.replace("/", "\\").startswith("\\\\"):
                touched.append(f"{name}({text})")
                return answer(text)
            return real(path, *args, **kwargs)

        monkeypatch.setattr(module, name, spy)

    def missing(text):
        raise FileNotFoundError(text)

    watch(os.path, "realpath", lambda _text: str(BACKEND / "nowhere"))
    watch(os, "stat", missing)
    watch(os, "lstat", missing)
    return touched


@pytest.mark.parametrize(
    "address",
    [
        "/static/%5C%5Chost.invalid%5Cshare%5Cx.js",
        "/static/%5C%5Chost.invalid%5Cshare%5Cx.js?v=1",
        "/static/%5C%5C%3F%5CUNC%5Chost.invalid%5Cshare%5Cx.js",
        "/static/%2F%2Fhost.invalid%2Fshare%2Fx.js",
        "/static/js/%5C%5Chost.invalid%5Cshare%5Cx.js",
        "/static/C%3A%5CWindows%5Cwin.ini",
        "/static/C%3Awin.ini",
    ],
)
def test_page_files_come_only_from_the_programs_folder(test_client, network_paths_touched, address):
    answer = test_client.get(address)

    assert answer.status_code == 404
    assert network_paths_touched == []


def test_page_files_still_arrive(test_client):
    assert test_client.get("/static/js/app.js").status_code == 200
    assert test_client.get("/static/css/tokens.css").status_code == 200
