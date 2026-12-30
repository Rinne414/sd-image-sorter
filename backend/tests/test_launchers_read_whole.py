"""An update replaces the .bat whose window is still open: that window must not go on in the new file."""

import os
import subprocess
import sys
from pathlib import Path

import pytest

from tests.test_release_build import load_release_builder

ROOT = Path(__file__).resolve().parents[2]

pytestmark = pytest.mark.skipif(sys.platform != "win32", reason=".bat only")

# Runs in place of the program: asks to be started again first, then replaces its own launcher.
PROGRAM = """
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
runs = here / "runs.txt"
count = len(runs.read_text()) if runs.exists() else 0
runs.write_text("x" * (count + 1))
if count < {restarts}:
    sys.exit(75)
launcher = here / "launcher.bat"
old = launcher.read_bytes()
launcher.write_bytes(b"REM " + b"n" * 400 + b"\\r\\n" + old + b"echo x>went-on.txt\\r\\n" * 200)
sys.exit({code})
"""


def _end_of(text: str, start: str) -> str:
    """What runs from the program on, without the search for Python and packages before it."""
    text = text.replace("\r\n", "\n")
    assert text.count(start) == 1
    return text[text.index(start) :]


def _run(
    folder: Path, end: str, *, restarts: int, code: int
) -> subprocess.CompletedProcess:
    program = PROGRAM.format(restarts=restarts, code=code)
    (folder / "backend").mkdir()
    for place in (folder / "main.py", folder / "update_cli.py"):
        place.write_text(program, encoding="utf-8")
    end = end.replace("backend\\update_cli.py", "update_cli.py")
    head = f'@echo off\nsetlocal enabledelayedexpansion\nset "PYTHON_CMD={sys.executable}"\nset "APP_PORT=1"\n'
    (folder / "launcher.bat").write_bytes(
        (head + end).replace("\n", "\r\n").encode("utf-8")
    )
    path = os.pathsep.join([str(Path(sys.executable).parent), os.environ["PATH"]])
    return subprocess.run(
        ["cmd.exe", "/c", ".\\launcher.bat"],
        cwd=folder,
        env={**os.environ, "PATH": path},
        input=b"x\r\n",
        capture_output=True,
        timeout=60,
    )


@pytest.mark.parametrize("name", ["run.bat", "run-portable.bat"])
def test_the_window_of_the_program_ends_where_it_was(tmp_path, name):
    if name == "run.bat":
        text = (ROOT / name).read_text(encoding="utf-8")
    else:
        text = (
            load_release_builder()
            .write_portable_launcher(tmp_path)
            .read_text(encoding="utf-8")
        )

    done = _run(tmp_path, _end_of(text, ":serve\n"), restarts=1, code=3)

    said = done.stdout.decode("utf-8", "replace")
    assert (tmp_path / "runs.txt").read_text() == "xx"
    assert "Restarting SD Image Sorter" in said
    assert "Server exited with code 3" in said
    assert not (tmp_path / "went-on.txt").exists()
    assert b"not recognized" not in done.stderr
    assert done.returncode == 3


@pytest.mark.parametrize(
    "code, words", [(0, "Update finished."), (1, "Update failed.")]
)
def test_the_window_of_the_updater_ends_where_it_was(tmp_path, code, words):
    text = (ROOT / "update.bat").read_text(encoding="utf-8").replace("\r\n", "\n")
    start = "(\n    " if '(\n    "!PYTHON_CMD!" backend' in text else ""

    done = _run(
        tmp_path,
        _end_of(text, f'{start}"!PYTHON_CMD!" backend\\update_cli.py %*\n'),
        restarts=0,
        code=code,
    )

    assert words in done.stdout.decode("utf-8", "replace")
    assert not (tmp_path / "went-on.txt").exists()
    assert b"not recognized" not in done.stderr
    assert done.returncode == code


# Where the windows of 3.7.0 to 3.12.0 go on reading: behind their call of the updater.
OLD_CALL = '"!PYTHON_CMD!" backend\\update_cli.py %*\r\n'
OLD_CALL_AT = 3455


def test_a_window_of_an_older_updater_does_not_run_the_new_one(tmp_path):
    new = (
        (ROOT / "update.bat")
        .read_text(encoding="utf-8")
        .replace("\r\n", "\n")
        .replace("\n", "\r\n")
    )
    head = f'@echo off\r\nsetlocal enabledelayedexpansion\r\nset "PYTHON_CMD={sys.executable}"\r\n'
    head += "REM " + "n" * (OLD_CALL_AT - len(head) - 6) + "\r\n"
    (tmp_path / "new.bat").write_text(
        head + new[OLD_CALL_AT:], encoding="utf-8", newline=""
    )
    tail = 'set "UPDATE_EXIT=!ERRORLEVEL!"\r\necho   Update finished.\r\npause\r\nexit /b 0\r\n'
    assert len(head) == OLD_CALL_AT
    (tmp_path / "backend").mkdir()
    (tmp_path / "launcher.bat").write_text(
        head + OLD_CALL + tail, encoding="utf-8", newline=""
    )
    (tmp_path / "backend" / "update_cli.py").write_text(
        "import shutil; open('runs.txt', 'a').write('x'); shutil.copy('new.bat', 'launcher.bat')",
        encoding="utf-8",
    )

    done = subprocess.run(
        ["cmd.exe", "/c", ".\\launcher.bat"],
        cwd=tmp_path,
        input=b"x\r\n",
        capture_output=True,
        timeout=60,
    )

    assert (tmp_path / "runs.txt").read_text() == "x"
    assert b"not recognized" not in done.stderr
    assert b"Press any key" in done.stdout


def test_a_window_of_an_older_program_finds_nothing_more_to_run(tmp_path):
    """It waits at the end of its own file: the new one must not be longer than those of 3.11.0 and 3.12.0.

    Too long? Shorten a remark. Once hardly anybody updates from 3.12.0 this test can go.
    """
    portable = load_release_builder().write_portable_launcher(tmp_path)

    assert (
        len(
            (ROOT / "run.bat")
            .read_text(encoding="utf-8")
            .replace("\n", "\r\n")
            .encode()
        )
        <= 15158
    )
    assert len(portable.read_bytes()) <= 13358
