"""An update that cannot be finished: the old version is put back, opened again, and the reason is kept for the page."""

import errno
import json
import stat
import subprocess
import sys
import time
from pathlib import Path

import pytest

import update_worker
from tests.test_update_worker import _prepare_pending_update

OLD = {
    "backend/a.py": "old a\n",
    "backend/b.py": "old b\n",
    "backend/gone.py": "old gone\n",
}
NEW = {
    "backend/a.py": "new a\n",
    "backend/b.py": "new b\n",
    "backend/added/c.py": "new c\n",
}


@pytest.fixture
def update(monkeypatch, tmp_path: Path):
    """A version 3.1.0 with an update to 3.1.1 waiting; `started` lists the launchers that were opened."""
    manifest, package, root, data, log = _prepare_pending_update(
        tmp_path,
        current_manifest_paths=[*OLD, "update/package-manifest.json"],
        new_manifest_paths=[*NEW, "update/package-manifest.json"],
        installed_files=OLD,
        payload_files=NEW,
    )
    pending = json.loads(manifest.read_text(encoding="utf-8"))
    manifest.write_text(json.dumps({**pending, "relaunch": True}), encoding="utf-8")
    started: list[str] = []
    monkeypatch.setattr(
        update_worker, "_wait_for_pid_exit", lambda pid, timeout_seconds, log_path: None
    )
    monkeypatch.setattr(
        update_worker,
        "_relaunch",
        lambda launcher, log_path: started.append(launcher.name),
    )
    monkeypatch.setattr(update_worker, "LOCKED_FILE_WAIT_SECONDS", 0.3, raising=False)
    monkeypatch.setattr("sys.argv", ["update_worker.py", "--manifest", str(manifest)])
    return {
        "manifest": manifest,
        "package": package,
        "root": root,
        "data": data,
        "log": log,
        "started": started,
    }


def _files(package: Path) -> dict[str, str]:
    return {
        path.relative_to(package).as_posix(): path.read_text(encoding="utf-8")
        for path in (package / "backend").rglob("*")
        if path.is_file()
    }


def _refuse(monkeypatch, name: str, error: OSError, times: int = 10**6) -> list[int]:
    """Writing the file `name` in the installed program fails, the first `times` times."""
    real = update_worker._swap
    tries: list[int] = []

    def swap(source, target):
        if target.name == name and "backups" not in target.parts and len(tries) < times:
            tries.append(1)
            raise error
        real(source, target)

    monkeypatch.setattr(update_worker, "_swap", swap)
    return tries


def _failure(update) -> dict:
    return json.loads(
        (update["root"] / "state" / "last-update-failure.json").read_text(
            encoding="utf-8"
        )
    )


def test_a_file_that_stays_locked_puts_the_old_version_back_and_opens_it(
    monkeypatch, update
):
    _refuse(
        monkeypatch, "c.py", PermissionError(errno.EACCES, "used by another process")
    )
    before = (update["package"] / "update" / "package-manifest.json").read_text(
        encoding="utf-8"
    )

    # "added/c.py" comes after a.py in the order of writing, so files were replaced before it.
    assert update_worker.main() == 1

    assert _files(update["package"]) == OLD
    assert not (update["package"] / "backend" / "added").exists()
    assert (update["package"] / "update" / "package-manifest.json").read_text(
        encoding="utf-8"
    ) == before
    assert not (update["root"] / "installed-manifest.json").exists()
    assert (update["data"] / "images.db").read_text(encoding="utf-8") == "USERDATA\n"
    assert update["started"] == ["run.sh"]
    failure = _failure(update)
    assert failure["version"] == "3.1.1"
    assert failure["reason"] == "file_locked"
    assert failure["file"] == "backend/added/c.py"
    assert failure["is_restored"] is True
    assert failure["at"] > 0


def test_a_file_locked_only_for_a_moment_is_tried_again(monkeypatch, update):
    tries = _refuse(
        monkeypatch,
        "b.py",
        PermissionError(errno.EACCES, "used by another process"),
        times=2,
    )
    (update["root"] / "state" / "last-update-failure.json").write_text(
        "{}", encoding="utf-8"
    )

    assert update_worker.main() == 0

    assert len(tries) == 2
    assert _files(update["package"]) == NEW
    assert update["started"] == ["run.sh"]
    # The failure of an earlier try is over.
    assert not (update["root"] / "state" / "last-update-failure.json").exists()


@pytest.mark.parametrize("is_log_full", [False, True])
def test_a_full_disk_leaves_no_half_written_file(monkeypatch, update, is_log_full):
    real, real_open = update_worker.shutil.copyfile, Path.open
    full: list[int] = []

    def copyfile(source, target):
        if Path(source).name == "b.py" and "worker" in Path(source).parts:
            full.append(1)
            Path(target).write_text("ne", encoding="utf-8")
            raise OSError(errno.ENOSPC, "No space left on device")
        return real(source, target)

    def open_path(self, *args, **kwargs):
        if is_log_full and full and self == update["log"]:
            raise OSError(errno.ENOSPC, "No space left on device")
        return real_open(self, *args, **kwargs)

    monkeypatch.setattr(update_worker.shutil, "copyfile", copyfile)
    monkeypatch.setattr(Path, "open", open_path)

    assert update_worker.main() == 1

    assert _files(update["package"]) == OLD
    assert _failure(update)["reason"] == "disk_full"
    # What was unpacked goes first: a full disk needs the room to put the old files back.
    assert not list((update["root"] / "worker").glob("extract-*"))
    assert update["started"] == ["run.sh"]


def test_a_damaged_download_changes_nothing_and_opens_the_old_version(update):
    archive = Path(
        json.loads(update["manifest"].read_text(encoding="utf-8"))["archive_path"]
    )
    archive.write_bytes(b"not a zip")

    assert update_worker.main() == 1

    assert _files(update["package"]) == OLD
    assert update["started"] == ["run.sh"]
    assert _failure(update)["reason"] == "other"
    assert _failure(update)["is_restored"] is True


def test_a_program_that_does_not_close_is_not_opened_a_second_time(monkeypatch, update):
    def still_there(pid, timeout_seconds, log_path):
        raise update_worker.AppStillRunning(
            f"Timed out waiting for process {pid} to exit"
        )

    monkeypatch.setattr(update_worker, "_wait_for_pid_exit", still_there)

    assert update_worker.main() == 1

    assert _files(update["package"]) == OLD
    assert update["started"] == []
    assert _failure(update)["reason"] == "still_running"


def test_old_files_that_cannot_be_put_back_are_told(monkeypatch, update):
    real = update_worker._swap
    written: list[str] = []

    def swap(source, target):
        if "backups" not in target.parts:
            # a.py is replaced once and is locked from then on; b.py never opens.
            if target.name == "b.py" or (target.name == "a.py" and "a.py" in written):
                raise PermissionError(errno.EACCES, "used by another process")
            written.append(target.name)
        real(source, target)

    monkeypatch.setattr(update_worker, "_swap", swap)

    assert update_worker.main() == 1

    assert _failure(update)["is_restored"] is False
    assert "Could not put back backend/a.py" in update["log"].read_text(
        encoding="utf-8"
    )


def test_a_file_that_somebody_only_reads_does_not_stop_the_update(update):
    """An open reader keeps Windows from swapping the file, not from writing it."""
    with (update["package"] / "backend" / "b.py").open(encoding="utf-8") as reader:
        reader.read(1)
        assert update_worker.main() == 0

    assert _files(update["package"]) == NEW


def test_writing_into_a_file_that_fails_half_way_leaves_the_old_text(tmp_path):
    source = tmp_path / "missing.py"
    target = tmp_path / "b.py"
    target.write_text("old text that is long\n", encoding="utf-8")

    with pytest.raises(FileNotFoundError):
        update_worker._overwrite(source, target)

    assert target.read_text(encoding="utf-8") == "old text that is long\n"


@pytest.mark.skipif(sys.platform != "win32", reason="only Windows locks files")
def test_a_file_really_locked_by_windows_puts_the_old_version_back(update):
    import ctypes

    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateFileW.restype = ctypes.c_void_p
    path = str(update["package"] / "backend" / "b.py")
    # Read access, shared with nobody, an existing file.
    handle = kernel.CreateFileW(path, 0x80000000, 0, None, 3, 0, None)
    assert handle not in (None, ctypes.c_void_p(-1).value)
    try:
        assert update_worker.main() == 1
    finally:
        kernel.CloseHandle(ctypes.c_void_p(handle))

    assert _files(update["package"]) == OLD
    assert _failure(update)["reason"] == "file_locked"
    assert _failure(update)["file"] == "backend/b.py"


def test_a_scanner_that_keeps_the_new_copy_open_does_not_make_two_versions(
    monkeypatch, update
):
    """The new text is written into the file, and only the copy beside it cannot be removed."""
    real_replace, real_remove = update_worker.os.replace, update_worker._remove

    def replace(source, target):
        if Path(target).name == "b.py" and "backups" not in Path(target).parts:
            raise PermissionError(errno.EACCES, "used by another process")
        real_replace(source, target)

    def remove(path):
        if path.name == "b.py.updating":
            raise PermissionError(errno.EACCES, "used by another process")
        real_remove(path)

    monkeypatch.setattr(update_worker.os, "replace", replace)
    monkeypatch.setattr(update_worker, "_remove", remove)

    assert update_worker.main() == 0

    assert _files(update["package"]) == {
        **NEW,
        "backend/b.py.updating": NEW["backend/b.py"],
    }
    assert update["started"] == ["run.sh"]


def _stop_at(monkeypatch, name: str, error: BaseException) -> None:
    real = update_worker._swap

    def swap(source, target):
        if target.name == name and "backups" not in target.parts:
            raise error
        real(source, target)

    monkeypatch.setattr(update_worker, "_swap", swap)


def test_ctrl_c_puts_the_old_version_back(monkeypatch, update):
    _stop_at(monkeypatch, "b.py", KeyboardInterrupt())

    with pytest.raises(KeyboardInterrupt):
        update_worker.apply_update(update["manifest"])

    assert _files(update["package"]) == OLD


def test_two_updaters_do_not_work_at_the_same_time(monkeypatch, update):
    monkeypatch.setattr(update_worker, "OTHER_UPDATER_WAIT_SECONDS", 0.3)
    hold = (
        "import sys, time; from pathlib import Path; import update_worker as w\n"
        "with w._one_at_a_time(Path(sys.argv[1])): print('held', flush=True); time.sleep(60)"
    )
    other = subprocess.Popen(
        [sys.executable, "-c", hold, str(update["root"])],
        cwd=Path(update_worker.__file__).parent,
        stdout=subprocess.PIPE,
    )
    try:
        assert other.stdout.readline().strip() == b"held"
        assert update_worker.main() == 1
        assert _files(update["package"]) == OLD
    finally:
        other.kill()
        other.wait()

    # A lock never outlives the process that had it.
    assert update_worker.main() == 0
    assert _files(update["package"]) == NEW


def test_a_console_without_the_letters_of_a_path_does_not_stop_the_update(
    monkeypatch, update
):
    def narrow(line):
        raise UnicodeEncodeError("charmap", line, 0, 1, "character maps to <undefined>")

    monkeypatch.setattr("builtins.print", narrow)

    assert update_worker.main() == 0
    assert _files(update["package"]) == NEW


def test_a_read_only_file_is_replaced(update):
    path = update["package"] / "backend" / "b.py"
    path.chmod(stat.S_IREAD)

    assert update_worker.main() == 0

    assert _files(update["package"]) == NEW


def test_files_that_are_the_same_in_both_versions_are_left_alone(monkeypatch, update):
    (update["package"] / "backend" / "b.py").write_text(
        NEW["backend/b.py"], encoding="utf-8"
    )
    written: list[str] = []
    real = update_worker._swap
    monkeypatch.setattr(
        update_worker,
        "_swap",
        lambda source, target: (written.append(target.name), real(source, target)),
    )

    assert update_worker.main() == 0

    assert _files(update["package"]) == NEW
    assert "b.py" not in written


def test_a_name_that_changed_only_its_capitals_is_there_once(monkeypatch, tmp_path):
    """One file on Windows, two on Linux: neither loses the new one or keeps the old one beside it."""
    manifest, package, _root, _data, _log = _prepare_pending_update(
        tmp_path,
        current_manifest_paths=["frontend/Foo.js", "update/package-manifest.json"],
        new_manifest_paths=["frontend/foo.js", "update/package-manifest.json"],
        installed_files={"frontend/Foo.js": "old\n"},
        payload_files={"frontend/foo.js": "new\n"},
    )
    monkeypatch.setattr(
        update_worker, "_wait_for_pid_exit", lambda pid, timeout_seconds, log_path: None
    )

    assert update_worker.apply_update(manifest) == 0

    assert [path.name.lower() for path in (package / "frontend").iterdir()] == [
        "foo.js"
    ]
    assert (package / "frontend" / "foo.js").read_text(encoding="utf-8") == "new\n"


def test_a_folder_that_became_a_file_and_back(monkeypatch, tmp_path):
    old = {"backend/svc/__init__.py": "old\n", "backend/tool": "old tool\n"}
    new = {"backend/svc": "new\n", "backend/tool/__init__.py": "new tool\n"}
    manifest, package, _root, _data, _log = _prepare_pending_update(
        tmp_path,
        current_manifest_paths=[*old, "update/package-manifest.json"],
        new_manifest_paths=[*new, "update/package-manifest.json"],
        installed_files=old,
        payload_files=new,
    )
    compiled = package / "backend" / "svc" / "__pycache__" / "__init__.cpython-311.pyc"
    compiled.parent.mkdir()
    compiled.write_bytes(b"compiled")
    monkeypatch.setattr(
        update_worker, "_wait_for_pid_exit", lambda pid, timeout_seconds, log_path: None
    )
    waiting = manifest.read_text(encoding="utf-8")

    with monkeypatch.context() as during:
        _stop_at(
            during,
            "installed-manifest.json",
            OSError(errno.ENOSPC, "No space left on device"),
        )
        with pytest.raises(update_worker.UpdateUndone) as undone:
            update_worker.apply_update(manifest)
        assert undone.value.left == []
        assert _files(package) == old

    manifest.write_text(waiting, encoding="utf-8")
    assert update_worker.apply_update(manifest) == 0
    assert _files(package) == new


@pytest.mark.skipif(sys.platform != "win32", reason="cmd.exe only")
@pytest.mark.parametrize("folder", ["AI&tools", "a^b", "my app (new)", "圖片 앱"])
def test_the_program_opens_again_from_a_folder_of_any_name(tmp_path, folder):
    launcher = tmp_path / folder / "run-portable.bat"
    launcher.parent.mkdir()
    launcher.write_text('@echo off\r\necho x> "%~dp0opened.txt"\r\n', encoding="utf-8")

    update_worker._relaunch(launcher, log_path=None)

    deadline = time.monotonic() + 20
    while not (launcher.parent / "opened.txt").exists() and time.monotonic() < deadline:
        time.sleep(0.1)
    assert (launcher.parent / "opened.txt").exists()


def test_the_desktop_program_is_told_and_starts_the_server_itself(monkeypatch, update):
    pending = json.loads(update["manifest"].read_text(encoding="utf-8"))
    update["manifest"].write_text(
        json.dumps({**pending, "relaunch": False, "shell_managed": True}),
        encoding="utf-8",
    )
    _refuse(
        monkeypatch, "b.py", PermissionError(errno.EACCES, "used by another process")
    )

    assert update_worker.main() == 1

    assert _files(update["package"]) == OLD
    assert update["started"] == []
    assert not update["manifest"].exists()
    assert _failure(update)["reason"] == "file_locked"
