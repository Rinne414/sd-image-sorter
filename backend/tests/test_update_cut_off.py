"""An update that was cut off in the middle (power, a killed updater): the next start of the program repairs it."""

# ruff: noqa: F811 (a fixture taken from another file has the name of the argument)

import errno
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

import pytest

import update_worker
from tests.test_update_put_back import NEW, OLD, _failure, _files, _stop_at, update  # noqa: F401


class PowerCut(BaseException):
    """Nothing after it runs."""


@pytest.fixture(autouse=True)
def _plain_start(monkeypatch):
    for name in (
        "SD_IMAGE_SORTER_UPDATE_DIR",
        "SD_IMAGE_SORTER_LAUNCHER",
        "SD_IMAGE_SORTER_UPDATE_TRIED",
    ):
        monkeypatch.delenv(name, raising=False)
    # On Linux the program is started again in its place; here the code of Windows is enough.
    monkeypatch.setattr(
        update_worker, "_start_again", lambda: update_worker.RESTART_EXIT_CODE
    )


def _cut_the_power(monkeypatch, update, name: str = "b.py") -> None:
    with monkeypatch.context() as during:
        _stop_at(during, name, PowerCut())

        def gone(*args, **kwargs):
            raise PowerCut

        during.setattr(update_worker, "_put_back", gone)
        with pytest.raises(PowerCut):
            update_worker.apply_update(update["manifest"])


def _note(update) -> Path:
    return update["root"] / "state" / "unfinished-update.json"


def test_the_next_start_puts_the_old_version_back(monkeypatch, update):
    _cut_the_power(monkeypatch, update, "installed-manifest.json")
    assert _files(update["package"]) == NEW

    assert update_worker.settle_before_start(update["package"]) == 75

    assert _files(update["package"]) == OLD
    assert not (update["package"] / "backend" / "added").exists()
    assert not update["manifest"].exists()
    failure = _failure(update)
    assert (failure["reason"], failure["version"]) == ("interrupted", "3.1.1")
    assert failure["is_restored"] is True
    # Only once: the start after that is an ordinary one.
    assert update_worker.settle_before_start(update["package"]) is None


@pytest.mark.skipif(sys.platform == "win32", reason="Windows has no such mark")
def test_the_launchers_of_linux_can_be_run_after_an_update(update):
    """The update is a zip: it does not carry the mark, and ./run.sh was refused after it."""
    launchers = [update["package"] / name for name in ("run.sh", "run-portable.sh")]
    for launcher in launchers:
        launcher.write_text("#!/bin/bash\n", encoding="utf-8")
        launcher.chmod(0o644)

    # A checkout of the code is somebody's own: only the folder of a package is touched.
    (update["package"] / "update" / "package-manifest.json").unlink(missing_ok=True)
    update_worker.settle_before_start(update["package"])
    assert [os.access(launcher, os.X_OK) for launcher in launchers] == [False, False]

    (update["package"] / "update").mkdir(exist_ok=True)
    (update["package"] / "update" / "package-manifest.json").write_text("{}", encoding="utf-8")
    update_worker.settle_before_start(update["package"])
    assert [os.access(launcher, os.X_OK) for launcher in launchers] == [True, True]


def test_without_the_copies_of_the_old_files_nothing_is_taken_away(monkeypatch, update):
    """Somebody made room and emptied the folder of the backups."""
    _cut_the_power(monkeypatch, update)
    before = _files(update["package"])
    shutil.rmtree(update["root"] / "backups")

    assert update_worker.settle_before_start(update["package"]) is None

    assert _files(update["package"]) == before
    assert _failure(update)["is_restored"] is False
    assert not _note(update).exists()


@pytest.mark.parametrize("is_copy", [False, True])
def test_the_folder_may_be_renamed_or_copied_in_between(monkeypatch, update, is_copy):
    _cut_the_power(monkeypatch, update)
    before = _files(update["package"])
    other = update["package"].with_name("another place")
    if is_copy:
        shutil.copytree(update["package"], other)
    else:
        update["package"].rename(other)

    assert update_worker.settle_before_start(other) == 75

    assert _files(other) == OLD
    if is_copy:
        assert _files(update["package"]) == before


def test_what_could_not_be_put_back_is_tried_again_at_the_next_start(
    monkeypatch, update
):
    _cut_the_power(monkeypatch, update)
    with monkeypatch.context() as during:
        _stop_at(
            during, "a.py", PermissionError(errno.EACCES, "used by another process")
        )
        # Something changed, so the program starts again; nothing changed, so it goes on and opens.
        assert update_worker.settle_before_start(update["package"]) == 75
        assert update_worker.settle_before_start(update["package"]) is None
        assert _failure(update)["is_restored"] is False

    assert update_worker.settle_before_start(update["package"]) == 75

    assert _files(update["package"]) == OLD
    assert _failure(update)["is_restored"] is True


def test_a_failed_update_that_was_put_back_in_part_keeps_its_reason(
    monkeypatch, update
):
    real = update_worker._swap
    locked: list[int] = []

    def swap(source, target):
        if "backups" not in target.parts and (
            target.name == "b.py" or (locked and target.name == "a.py")
        ):
            locked.append(1)
            raise PermissionError(errno.EACCES, "used by another process")
        real(source, target)

    with monkeypatch.context() as during:
        during.setattr(update_worker, "_swap", swap)
        assert update_worker.main() == 1
        assert _files(update["package"])["backend/a.py"] == NEW["backend/a.py"]
        assert _failure(update)["is_restored"] is False

    assert update_worker.settle_before_start(update["package"]) == 75

    assert _files(update["package"]) == OLD
    failure = _failure(update)
    assert (failure["reason"], failure["file"], failure["is_restored"]) == (
        "file_locked",
        "backend/b.py",
        True,
    )


def test_a_finished_update_is_not_undone_because_its_note_stayed(monkeypatch, update):
    real = update_worker._remove

    def remove(path):
        if path == _note(update):
            raise PermissionError(errno.EACCES, "used by another process")
        real(path)

    with monkeypatch.context() as during:
        during.setattr(update_worker, "_remove", remove)
        assert update_worker.main() == 0
        assert _note(update).exists()
        assert update_worker.settle_before_start(update["package"]) is None

    assert update_worker.settle_before_start(update["package"]) is None

    assert _files(update["package"]) == NEW
    assert not _note(update).exists()
    assert not (update["root"] / "state" / "last-update-failure.json").exists()


def test_a_note_that_cannot_be_removed_does_not_start_the_program_for_ever(
    monkeypatch, update
):
    _cut_the_power(monkeypatch, update)
    monkeypatch.setattr(update_worker, "_drop", lambda path, *, log_path=None: None)

    assert update_worker.settle_before_start(update["package"]) == 75
    assert update_worker.settle_before_start(update["package"]) is None

    assert _files(update["package"]) == OLD


def test_a_cut_while_the_old_files_are_put_back(monkeypatch, update):
    _cut_the_power(monkeypatch, update)
    with monkeypatch.context() as during:
        _stop_at(during, "a.py", PowerCut())
        with pytest.raises(PowerCut):
            update_worker.settle_before_start(update["package"])

    assert update_worker.settle_before_start(update["package"]) == 75

    assert _files(update["package"]) == OLD


def test_half_written_copies_go_too(monkeypatch, update):
    _cut_the_power(monkeypatch, update)
    (update["package"] / "backend" / "b.py.updating").write_text("ne", encoding="utf-8")

    assert update_worker.settle_before_start(update["package"]) == 75

    assert _files(update["package"]) == OLD


def test_a_new_update_starts_from_one_whole_version(monkeypatch, update):
    waiting = update["manifest"].read_text(encoding="utf-8")
    _cut_the_power(monkeypatch, update)
    update["manifest"].write_text(waiting, encoding="utf-8")
    with monkeypatch.context() as during:
        _stop_at(during, "b.py", OSError(errno.ENOSPC, "No space left on device"))
        assert update_worker.main() == 1

    assert _files(update["package"]) == OLD
    # The repair of the first one did not take the waiting second one for its own.
    assert _failure(update)["reason"] == "disk_full"
    assert update["started"] == ["run.sh"]


def test_a_copy_left_before_the_first_file_was_replaced_goes_too(monkeypatch, update):
    _cut_the_power(monkeypatch, update, "a.py")
    (update["package"] / "backend" / "gone.py").write_text(
        OLD["backend/gone.py"], encoding="utf-8"
    )
    (update["package"] / "backend" / "a.py.updating").write_text("ne", encoding="utf-8")

    assert update_worker.settle_before_start(update["package"]) is None

    assert _files(update["package"]) == OLD


@pytest.mark.parametrize(
    "name", ["data/images.db", "../beside.txt", "update/state/update.lock"]
)
def test_a_note_never_takes_away_what_is_no_file_of_the_program(
    monkeypatch, update, name
):
    _cut_the_power(monkeypatch, update)
    beside = update["package"].parent / "beside.txt"
    beside.write_text("mine", encoding="utf-8")
    note = json.loads(_note(update).read_text(encoding="utf-8"))
    _note(update).write_text(json.dumps({**note, "added": [name]}), encoding="utf-8")

    assert update_worker.settle_before_start(update["package"]) is None

    assert beside.read_text(encoding="utf-8") == "mine"
    assert (update["data"] / "images.db").exists()


def test_the_note_that_it_was_tried_is_not_handed_on(monkeypatch, update):
    monkeypatch.setenv("SD_IMAGE_SORTER_UPDATE_TRIED", "1")

    assert update_worker.settle_before_start(update["package"]) is None

    assert "SD_IMAGE_SORTER_UPDATE_TRIED" not in os.environ


def test_a_note_that_cannot_be_read_does_not_keep_the_program_closed(update):
    _note(update).write_text("{", encoding="utf-8")

    assert update_worker.settle_before_start(update["package"]) is None


@pytest.fixture
def busy_updater(update):
    """Another process that holds the lock of the updater."""
    hold = (
        "import sys, time; from pathlib import Path; import update_worker as w\n"
        "with w._one_at_a_time(Path(sys.argv[1])): print('held', flush=True); time.sleep(float(sys.argv[2]))"
    )

    def start(seconds: float) -> subprocess.Popen:
        other = subprocess.Popen(
            [sys.executable, "-c", hold, str(update["root"]), str(seconds)],
            cwd=Path(update_worker.__file__).parent,
            stdout=subprocess.PIPE,
        )
        assert other.stdout.readline().strip() == b"held"
        return other

    return start


def test_the_program_does_not_start_beside_an_updater_at_work(update, busy_updater):
    other = busy_updater(1.5)
    began = time.monotonic()

    assert update_worker.settle_before_start(update["package"]) == 75

    assert time.monotonic() - began > 1
    other.wait()
    assert update_worker.settle_before_start(update["package"]) is None


def test_an_updater_that_takes_very_long_is_not_joined_by_the_program(
    monkeypatch, update, busy_updater, capsys
):
    monkeypatch.setattr(update_worker, "START_WAIT_SECONDS", 0.5)
    other = busy_updater(60)
    try:
        assert update_worker.settle_before_start(update["package"]) == 1
    finally:
        other.kill()
        other.wait()
    assert "Start the program again in a few minutes" in capsys.readouterr().out


@pytest.mark.skipif(sys.platform != "win32", reason=".bat only")
def test_a_bat_that_is_opened_beside_an_updater_ends_and_leaves_the_opening_to_it(
    monkeypatch, update, busy_updater
):
    (update["package"] / "run.bat").write_text("@echo off\r\n", encoding="utf-8")
    monkeypatch.setenv("SD_IMAGE_SORTER_LAUNCHER", "run.bat")
    other = busy_updater(60)
    try:
        assert update_worker.settle_before_start(update["package"]) == 0
    finally:
        other.kill()
        other.wait()


# The new launcher is longer than the old one. cmd.exe goes on at the same place of the changed
# file, so it may only change after the window is through.
LAUNCHER = """@echo off
{padding}setlocal enabledelayedexpansion
cd /d "%~dp0"
set "SD_IMAGE_SORTER_LAUNCHER=run.bat"
:serve
"{python}" backend\\main.py
set "CODE=!ERRORLEVEL!"
echo {version} !CODE!>> "%~dp0codes.txt"
if "!CODE!"=="75" goto serve
"""


@pytest.mark.skipif(sys.platform != "win32", reason=".bat only")
def test_a_bat_is_put_back_only_after_its_window_is_through(tmp_path):
    package, backup = (
        tmp_path / "app",
        tmp_path / "app" / "update" / "backups" / "1-9.9.9",
    )
    source = Path(update_worker.__file__)
    start = (
        "import sys; from pathlib import Path; from update_worker import settle_before_start\n"
        "root = Path(__file__).resolve().parent.parent; code = settle_before_start(root)\n"
        "if code is not None: sys.exit(code)\n"
        "(root / 'opened.txt').write_text(VERSION); sys.exit(0)\n"
    )
    for place, version, padding in (
        (package, "new", "REM " + "x" * 700 + "\n"),
        (backup, "old", ""),
    ):
        (place / "backend").mkdir(parents=True)
        (place / "backend" / "main.py").write_text(
            start.replace("VERSION", repr(version)), encoding="utf-8"
        )
        (place / "run.bat").write_text(
            LAUNCHER.format(padding=padding, python=sys.executable, version=version),
            encoding="utf-8",
        )
    shutil.copy(source, package / "backend" / "update_worker.py")
    state = package / "update" / "state"
    state.mkdir()
    note = {
        "update_id": "1",
        "version": "9.9.9",
        "backup": "backups/1-9.9.9",
        "replaced": ["backend/main.py", "run.bat"],
        "added": [],
        "manifest": "pending-update-9.9.9.json",
    }
    (state / "unfinished-update.json").write_text(json.dumps(note), encoding="utf-8")
    env = {
        name: value
        for name, value in os.environ.items()
        if not name.startswith("SD_IMAGE_SORTER_")
    }

    subprocess.run(
        ["cmd.exe", "/c", ".\\run.bat"],
        cwd=package,
        env=env,
        stdin=subprocess.DEVNULL,
        timeout=60,
    )

    deadline = time.monotonic() + 40
    while (
        not (package / "codes.txt").read_text().startswith("new 0")
        or not (package / "opened.txt").exists()
    ):
        assert time.monotonic() < deadline, (package / "codes.txt").read_text()
        time.sleep(0.2)
    assert (package / "opened.txt").read_text() == "old"
    assert (package / "run.bat").read_text(encoding="utf-8") == (
        backup / "run.bat"
    ).read_text(encoding="utf-8")
    assert not (state / "unfinished-update.json").exists()


@pytest.mark.skipif(sys.platform == "win32", reason="there the launcher starts it again")
def test_on_linux_the_program_goes_on_by_itself_after_the_updater(tmp_path):
    root = tmp_path / "update"
    (root / "state").mkdir(parents=True)
    backend = Path(update_worker.__file__).parent
    hold = (
        "import sys, time; from pathlib import Path; import update_worker as w\n"
        "with w._one_at_a_time(Path(sys.argv[1])): print('held', flush=True); time.sleep(2)"
    )
    program = tmp_path / "program.py"
    program.write_text(
        "import sys; from pathlib import Path\n"
        f"sys.path.insert(0, {str(backend)!r})\n"
        "from update_worker import settle_before_start\n"
        "code = settle_before_start(Path(__file__).parent)\n"
        "print('opened', code, sys.argv[1:])\n",
        encoding="utf-8",
    )
    other = subprocess.Popen(
        [sys.executable, "-c", hold, str(root)], cwd=backend, stdout=subprocess.PIPE
    )
    assert other.stdout.readline().strip() == b"held"

    done = subprocess.run(
        [sys.executable, str(program), "--port", "0"],
        env={**os.environ, "SD_IMAGE_SORTER_UPDATE_DIR": str(root)},
        capture_output=True,
        timeout=60,
    )

    other.wait()
    assert done.stdout.decode().splitlines()[-1] == "opened None ['--port', '0']"


@pytest.mark.skipif(sys.platform != "win32", reason="elsewhere the program goes on")
def test_main_looks_before_it_reads_anything_else(tmp_path):
    """The launchers and the desktop program start again on 75."""
    root = tmp_path / "update"
    root.mkdir()
    (root / "state").mkdir()
    hold = (
        "import sys, time; from pathlib import Path; import update_worker as w\n"
        "with w._one_at_a_time(Path(sys.argv[1])): print('held', flush=True); time.sleep(2)"
    )
    backend = Path(update_worker.__file__).parent
    other = subprocess.Popen(
        [sys.executable, "-c", hold, str(root)], cwd=backend, stdout=subprocess.PIPE
    )
    assert other.stdout.readline().strip() == b"held"
    env = {
        name: value
        for name, value in os.environ.items()
        if name != "SD_IMAGE_SORTER_LAUNCHER"
    }

    done = subprocess.run(
        [sys.executable, "-X", "importtime", str(backend / "main.py"), "--port", "0"],
        env={
            **env,
            "SD_IMAGE_SORTER_UPDATE_DIR": str(root),
            "SD_IMAGE_SORTER_UPDATE_TRIED": "",
        },
        capture_output=True,
        timeout=60,
    )

    other.wait()
    assert done.returncode == 75, done.stderr.decode("utf-8", "replace")[-2000:]
    assert b"fastapi" not in done.stderr
