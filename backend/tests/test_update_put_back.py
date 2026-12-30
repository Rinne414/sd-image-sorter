"""An update that cannot be finished: the old version is put back, opened again, and the reason is kept for the page."""

import errno
import json
import sys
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


def test_a_full_disk_leaves_no_half_written_file(monkeypatch, update):
    real = update_worker.shutil.copy2

    def copy2(source, target):
        if Path(source).name == "b.py" and "worker" in Path(source).parts:
            Path(target).write_text("ne", encoding="utf-8")
            raise OSError(errno.ENOSPC, "No space left on device")
        return real(source, target)

    monkeypatch.setattr(update_worker.shutil, "copy2", copy2)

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
