"""
Detached worker that applies a downloaded update archive after the main app exits.

This module intentionally uses only the Python standard library so it can run
while the application files are being replaced.

An update is all or nothing: when a file cannot be written, the files replaced
so far are put back from the backup, the old version is opened again, and
``update/state/last-update-failure.json`` says why (the page reads it). When the
power goes off in the middle, ``update/state/unfinished-update.json`` stays and
the next start of the program puts the old files back (``settle_before_start``,
called by ``main.py`` before it loads anything else).

One file on purpose, whatever its length: it has to work while the files beside
it are of two versions.
"""

from __future__ import annotations

import argparse
import errno
import json
import os
import shutil
import stat
import subprocess
import sys
import tarfile
import time
import zipfile
from contextlib import contextmanager
from pathlib import Path, PurePosixPath
from typing import BinaryIO, Callable, Iterable, Iterator, NamedTuple, Optional

PACKAGE_MANIFEST_RELATIVE_PATH = Path("update") / "package-manifest.json"
INSTALLED_MANIFEST_RELATIVE_PATH = Path("update") / "installed-manifest.json"
INSTALLED_MANIFEST_NAME = INSTALLED_MANIFEST_RELATIVE_PATH.as_posix()
# The in-app updater is only allowed to touch release-managed application files.
# User and runtime state must survive every update attempt, even if a future
# release manifest is built incorrectly. `data/` holds the database, favorites,
# downloaded models, caches, thumbnails, manual-sort session persistence, and
# other package-local state.
# The update subfolders below are runtime workspaces used by the updater itself
# and must never be replaced by release assets.
PROTECTED_RUNTIME_PREFIXES = (
    Path("data"),
    Path("output"),
    Path("update") / "backups",
    Path("update") / "downloads",
    Path("update") / "logs",
    Path("update") / "state",
    Path("update") / "worker",
)
ALLOWED_UPDATE_MANAGED_PATHS = {
    PACKAGE_MANIFEST_RELATIVE_PATH.as_posix(),
    INSTALLED_MANIFEST_NAME,
}
LAST_FAILURE_NAME = "last-update-failure.json"
UNFINISHED_NAME = "unfinished-update.json"
# A virus scanner holds a file it has just seen for a few seconds.
LOCKED_FILE_WAIT_SECONDS = 15.0
_WINDOWS_DISK_FULL = {39, 112}
OTHER_UPDATER_WAIT_SECONDS = 300.0
# Shorter than the desktop program waits for the server (desktop/src/backend.js), so that it can say why.
START_WAIT_SECONDS = 120.0
LOCK_NAME = "update.lock"
# What the launchers and the desktop program start the server again on (app_lifecycle.py).
RESTART_EXIT_CODE = 75
LAUNCHER_ENV = "SD_IMAGE_SORTER_LAUNCHER"
LINUX_LAUNCHERS = ("run.sh", "run-portable.sh")
TRIED_ENV = "SD_IMAGE_SORTER_UPDATE_TRIED"
# cmd.exe reads the next line of a running .bat from the disk. The launchers of today are read to their
# end before the program starts; those up to 3.12.0 have to be through before the file changes.
LAUNCHER_CLOSES_SECONDS = 2.0


class AppStillRunning(TimeoutError):
    """The program did not close, so nothing was touched and it must not be opened a second time."""


class FileNotReplaced(Exception):
    """One file of the package could not be read, written or removed."""

    def __init__(self, relative: str, cause: OSError) -> None:
        super().__init__(f"{relative}: {cause}")
        self.relative = relative
        self.cause = cause


class Backup(NamedTuple):
    """The files an update touches, as they were before it."""

    folder: Path
    replaced: list[str]
    """Files the old version had; each has its copy in ``folder``."""
    added: list[str]
    """Files only the new version has."""


class UpdaterAtWork(TimeoutError):
    """Another updater did not finish in time."""


class UpdateUndone(Exception):
    """The update stopped half way; ``left`` names the files that could not be put back."""

    def __init__(self, cause: Exception, left: list[str]) -> None:
        super().__init__(str(cause))
        self.cause = cause
        self.left = left


def _log(message: str, *, log_path: Optional[Path] = None) -> None:
    """Never raises: a full disk or a console without the letters of a path must not stop an update."""
    timestamp = time.strftime("%Y-%m-%d %H:%M:%S")
    line = f"[{timestamp}] {message}"
    try:
        print(line)
    except (OSError, ValueError):
        pass
    if log_path is None:
        return
    try:
        log_path.parent.mkdir(parents=True, exist_ok=True)
        with log_path.open("a", encoding="utf-8", errors="backslashreplace") as handle:
            handle.write(line + "\n")
    except OSError:
        pass


def _read_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def _windows_pid_exists(pid: int) -> bool:
    import ctypes

    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    process_query_limited_information = 0x1000
    still_active = 259
    error_access_denied = 5

    handle = kernel32.OpenProcess(process_query_limited_information, False, pid)
    if not handle:
        return ctypes.get_last_error() == error_access_denied

    try:
        exit_code = ctypes.c_ulong()
        if not kernel32.GetExitCodeProcess(handle, ctypes.byref(exit_code)):
            return True
        return exit_code.value == still_active
    finally:
        kernel32.CloseHandle(handle)


def _pid_exists(pid: int) -> bool:
    if pid <= 0:
        return False
    if sys.platform == "win32":
        return _windows_pid_exists(pid)

    try:
        os.kill(pid, 0)
    except PermissionError:
        return True
    except OSError:
        return False
    return True


def _wait_for_pid_exit(pid: int, *, timeout_seconds: float, log_path: Optional[Path]) -> None:
    """Until the program is gone, and its launcher has said so in its window."""
    deadline = time.time() + timeout_seconds
    while time.time() < deadline:
        if not _pid_exists(pid):
            time.sleep(LAUNCHER_CLOSES_SECONDS)
            return
        time.sleep(0.5)
    raise AppStillRunning(f"Timed out waiting for process {pid} to exit")


def _safe_relative_path(name: str) -> Path:
    normalized = str(name or "").replace("\\", "/").strip()
    relative = PurePosixPath(normalized)
    if not normalized or relative.is_absolute() or normalized[:2].endswith(":"):
        raise ValueError(f"Archive entry must be relative: {name}")
    if ".." in relative.parts:
        raise ValueError(f"Archive entry escapes target root: {name}")
    return Path(*relative.parts)


def _extract_archive(archive_path: Path, target_dir: Path, *, log_path: Optional[Path]) -> None:
    if archive_path.suffix.lower() == ".zip":
        with zipfile.ZipFile(archive_path, "r") as archive:
            for member in archive.infolist():
                relative = _safe_relative_path(member.filename)
                destination = target_dir / relative
                if member.is_dir():
                    destination.mkdir(parents=True, exist_ok=True)
                    continue
                destination.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(member, "r") as src, destination.open("wb") as dst:
                    shutil.copyfileobj(src, dst)
        return

    if archive_path.name.lower().endswith((".tar.gz", ".tgz")):
        with tarfile.open(archive_path, "r:gz") as archive:
            for member in archive.getmembers():
                relative = _safe_relative_path(member.name)
                destination = target_dir / relative
                if member.isdir():
                    destination.mkdir(parents=True, exist_ok=True)
                    continue
                if not member.isfile():
                    continue
                destination.parent.mkdir(parents=True, exist_ok=True)
                extracted = archive.extractfile(member)
                if extracted is None:
                    continue
                with extracted, destination.open("wb") as dst:
                    shutil.copyfileobj(extracted, dst)
        return

    raise ValueError(f"Unsupported archive format: {archive_path.name}")


def _load_manifest(path: Path) -> dict:
    if not path.exists():
        return {"managed_paths": []}
    payload = _read_json(path)
    managed_paths = payload.get("managed_paths")
    if not isinstance(managed_paths, list):
        payload["managed_paths"] = []
    return payload


def _is_relative_to(path: Path, prefix: Path) -> bool:
    return path == prefix or prefix in path.parents


def _is_protected_runtime_path(relative: Path) -> bool:
    relative = _safe_relative_path(relative.as_posix())
    if relative.as_posix() in ALLOWED_UPDATE_MANAGED_PATHS:
        return False
    return any(_is_relative_to(relative, prefix) for prefix in PROTECTED_RUNTIME_PREFIXES)


def is_protected_runtime_path(relative_path: str | Path) -> bool:
    """Return whether a package-relative path is protected runtime state."""
    relative_text = relative_path.as_posix() if isinstance(relative_path, Path) else str(relative_path)
    return _is_protected_runtime_path(_safe_relative_path(relative_text))


def _extract_managed_paths(
    manifest: dict,
    *,
    manifest_label: str,
    reject_protected: bool,
    reject_invalid: bool,
    log_path: Optional[Path],
) -> set[str]:
    # We validate manifests here instead of trusting the packager because this
    # worker is the last line of defense before files are deleted or replaced.
    raw_paths = manifest.get("managed_paths") or []
    if not isinstance(raw_paths, list):
        raw_paths = []

    normalized_paths: set[str] = set()
    invalid_entries: list[str] = []
    protected_entries: list[str] = []

    for raw_entry in raw_paths:
        try:
            relative = _safe_relative_path(str(raw_entry))
        except Exception:
            invalid_entries.append(str(raw_entry))
            continue

        relative_text = relative.as_posix()
        if _is_protected_runtime_path(relative):
            protected_entries.append(relative_text)
            continue
        normalized_paths.add(relative_text)

    if invalid_entries:
        sample = ", ".join(invalid_entries[:5])
        message = f"{manifest_label} contains invalid managed path(s): {sample}"
        if reject_invalid:
            raise ValueError(message)
        _log(f"Ignored {len(invalid_entries)} invalid managed path(s) from {manifest_label}", log_path=log_path)

    if protected_entries:
        sample = ", ".join(protected_entries[:5])
        message = f"{manifest_label} tried to manage protected runtime path(s): {sample}"
        if reject_protected:
            raise ValueError(message)
        _log(f"Ignored {len(protected_entries)} protected runtime path(s) from {manifest_label}", log_path=log_path)

    return normalized_paths


def validate_update_manifest_managed_paths(manifest: dict, *, manifest_label: str = "update manifest") -> set[str]:
    """Strictly validate managed paths from a newly downloaded update manifest."""
    return _extract_managed_paths(
        manifest,
        manifest_label=manifest_label,
        reject_protected=True,
        reject_invalid=True,
        log_path=None,
    )


def _resolve_payload_root(extracted_root: Path) -> Path:
    direct_manifest = extracted_root / PACKAGE_MANIFEST_RELATIVE_PATH
    if direct_manifest.exists():
        return extracted_root

    matches = list(extracted_root.glob(f"*/{PACKAGE_MANIFEST_RELATIVE_PATH.as_posix()}"))
    if len(matches) == 1:
        return matches[0].parent.parent

    recursive_matches = list(extracted_root.rglob(PACKAGE_MANIFEST_RELATIVE_PATH.name))
    normalized_matches = [
        match for match in recursive_matches
        if match.relative_to(extracted_root).as_posix().endswith(PACKAGE_MANIFEST_RELATIVE_PATH.as_posix())
    ]
    if len(normalized_matches) == 1:
        return normalized_matches[0].parent.parent

    raise FileNotFoundError(
        f"Could not locate {PACKAGE_MANIFEST_RELATIVE_PATH.as_posix()} inside extracted update archive"
    )


def _wait_while_locked(action: Callable[[], None]) -> None:
    """Do it, and try again for a while when another program holds the file."""
    deadline = time.monotonic() + LOCKED_FILE_WAIT_SECONDS
    while True:
        try:
            return action()
        except PermissionError:
            if time.monotonic() >= deadline:
                raise
            time.sleep(0.1)


def _drop(path: Path, *, log_path: Optional[Path] = None) -> None:
    """Remove a file that is no longer needed; one that cannot be removed is only noted."""
    try:
        _wait_while_locked(lambda: _remove(path))
    except OSError as exc:
        _log(f"Could not remove {path}: {exc}", log_path=log_path)


def _is_same(one: Path, other: Path) -> bool:
    try:
        return one.stat().st_size == other.stat().st_size and one.read_bytes() == other.read_bytes()
    except OSError:
        return False


def _is_one_file(one: Path, other: Path) -> bool:
    try:
        return one.samefile(other)
    except OSError:
        return False


def _let_write(path: Path) -> None:
    """Windows neither replaces nor removes a file marked read-only; the update brings its own mark."""
    if sys.platform == "win32" and path.is_file() and not os.access(path, os.W_OK):
        path.chmod(path.stat().st_mode | stat.S_IWRITE)


def _remove(path: Path) -> None:
    _let_write(path)
    path.unlink(missing_ok=True)


def _to_disk(path: Path) -> None:
    """Out of the memory of the system: a power cut must not leave an empty file under this name."""
    with path.open("r+b") as handle:
        os.fsync(handle.fileno())


def _overwrite(src: Path, dst: Path) -> None:
    """Write into the file as it stands; when that fails half way it holds its old text again."""
    with dst.open("r+b") as out:
        before = out.read()
        try:
            out.seek(0)
            out.write(src.read_bytes())
            out.truncate()
            out.flush()
            os.fsync(out.fileno())
        except OSError:
            out.seek(0)
            out.write(before)
            out.truncate()
            raise
    try:
        shutil.copystat(src, dst)
    except OSError as exc:
        _log(f"Could not set the date of {dst}: {exc}")


def _swap(unfinished: Path, dst: Path) -> None:
    _let_write(dst)
    try:
        os.replace(unfinished, dst)
    except PermissionError:
        # Windows does not swap a file that somebody reads, but lets it be written.
        if not dst.is_file():
            raise
        _overwrite(unfinished, dst)
        # The new text stands; whoever still reads this copy does not undo that.
        _take_away_copy(unfinished)


def _unfinished_name(path: Path) -> Path:
    return path.with_name(path.name + ".updating")


def _take_away_copy(unfinished: Path) -> None:
    """One try: what stays is taken by ``_sweep`` at the end."""
    try:
        _remove(unfinished)
    except OSError as exc:
        _log(f"Could not remove {unfinished} yet: {exc}")


def _copy_file(src: Path, dst: Path) -> None:
    """Copy so that ``dst`` is the old file or the new one, never half of it. One try, no waiting."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    unfinished = _unfinished_name(dst)
    try:
        _let_write(unfinished)
        shutil.copyfile(src, unfinished)
        _to_disk(unfinished)
        shutil.copystat(src, unfinished)
        _swap(unfinished, dst)
    except BaseException:
        _take_away_copy(unfinished)
        raise


def _sweep(package_root: Path, paths: Iterable[str], *, log_path: Optional[Path]) -> None:
    """Copies that could not be removed at once, or were left by an update that was cut off."""
    for relative_text in paths:
        unfinished = _unfinished_name(package_root / relative_text)
        if unfinished.exists():
            _drop(unfinished, log_path=log_path)
            _prune_empty_dirs(unfinished.parent, stop_at=package_root)


def _write_whole(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    unfinished = _unfinished_name(path)
    unfinished.write_text(text, encoding="utf-8")
    _wait_while_locked(lambda: _to_disk(unfinished))
    _wait_while_locked(lambda: _swap(unfinished, path))


def _copy_managed_files(src_root: Path, dst_root: Path, managed_paths: set[str]) -> int:
    copied = 0
    for relative_text in sorted(managed_paths):
        relative = Path(relative_text)
        source = src_root / relative
        if not source.is_file():
            raise FileNotFoundError(f"Update payload is missing managed file: {relative_text}")
        try:
            _wait_while_locked(lambda: _copy_file(source, dst_root / relative))
        except OSError as exc:
            _prune_empty_dirs((dst_root / relative).parent, stop_at=dst_root)
            raise FileNotReplaced(relative_text, exc) from exc
        copied += 1
    return copied


def _prune_empty_dirs(path: Path, *, stop_at: Path) -> None:
    current = path
    while current != stop_at and current.exists():
        try:
            # What Python compiled from files that are gone.
            if [entry.name for entry in current.iterdir()] == ["__pycache__"]:
                shutil.rmtree(current / "__pycache__")
            current.rmdir()
        except OSError:
            return
        current = current.parent


def _new_backup_folder(update_root: Path, version: str) -> Path:
    """A folder nothing was backed up into before, also within one second."""
    base = update_root / "backups" / f"{int(time.time())}-{version}"
    folder, number = base, 2
    while folder.exists():
        folder, number = base.with_name(f"{base.name}-{number}"), number + 1
    folder.mkdir(parents=True)
    return folder


def _back_up(package_root: Path, paths: set[str], folder: Path, *, log_path: Optional[Path]) -> Backup:
    replaced: list[str] = []
    for relative_text in sorted(paths):
        source = package_root / relative_text
        if not source.is_file():
            continue
        try:
            _wait_while_locked(lambda: _copy_file(source, folder / relative_text))
        except OSError as exc:
            raise FileNotReplaced(relative_text, exc) from exc
        replaced.append(relative_text)
    if replaced:
        _log(f"Backed up {len(replaced)} existing file(s) to {folder}", log_path=log_path)
    return Backup(folder, replaced, sorted(paths.difference(replaced)))


def _remove_obsolete_files(package_root: Path, obsolete: set[str], *, log_path: Optional[Path]) -> None:
    removed = 0
    for relative_text in sorted(obsolete):
        relative = Path(relative_text)
        target = package_root / relative
        if target.is_file():
            try:
                _wait_while_locked(lambda: _remove(target))
            except OSError as exc:
                raise FileNotReplaced(relative_text, exc) from exc
            removed += 1
            _prune_empty_dirs(target.parent, stop_at=package_root)
    if removed:
        _log(f"Removed {removed} obsolete file(s)", log_path=log_path)


def _still_new(package_root: Path, backup: Backup) -> list[str]:
    """What is not yet as it was before the update. What only the new version has comes first:
    it may stand where an old file or folder was."""
    return [path for path in sorted(backup.added, reverse=True) if (package_root / path).is_file()] + [
        path for path in sorted(backup.replaced) if not _is_same(backup.folder / path, package_root / path)
    ]


def _lost_copies(backup: Backup) -> list[str]:
    return [path for path in backup.replaced if not (backup.folder / path).is_file()]


def _put_back(package_root: Path, backup: Backup, *, log_path: Optional[Path]) -> list[str]:
    """Make the files what they were before the update; returns those that could not be put back."""
    lost = _lost_copies(backup)
    if lost:
        # Without its copy a file would only be taken away, and with it the program.
        _log(f"{len(lost)} file(s) are missing in {backup.folder}; nothing is put back", log_path=log_path)
        return lost
    left = _still_new(package_root, backup)
    total = len(left)
    problems: dict[str, OSError] = {}
    deadline = time.monotonic() + LOCKED_FILE_WAIT_SECONDS
    while left:
        for path in left:
            target = package_root / path
            problems.pop(path, None)
            try:
                if path in backup.added:
                    _remove(target)
                    _prune_empty_dirs(target.parent, stop_at=package_root)
                else:
                    _copy_file(backup.folder / path, target)
            except OSError as exc:
                problems[path] = exc
        left = list(problems)
        if time.monotonic() >= deadline:
            break
        if left:
            time.sleep(0.2)
    for path, problem in problems.items():
        _log(f"Could not put back {path}: {problem}", log_path=log_path)
    if total:
        _log(f"Put back {total - len(left)} of {total} file(s) from {backup.folder}", log_path=log_path)
    _sweep(package_root, [*backup.replaced, *backup.added], log_path=log_path)
    return left


def _try_lock(handle: BinaryIO) -> bool:
    """The lock belongs to the process: it is gone when the process is, however it ended."""
    try:
        if sys.platform == "win32":
            import msvcrt

            handle.seek(0)
            msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl

            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except (PermissionError, BlockingIOError):
        return False
    except OSError as exc:
        _log(f"This disk knows no locks ({exc}); going on without one")
    return True


def _is_updater_at_work(update_root: Path) -> bool:
    try:
        with (update_root / "state" / LOCK_NAME).open("r+b") as handle:
            return not _try_lock(handle)
    except OSError:
        return False


@contextmanager
def _one_at_a_time(update_root: Path, *, seconds: Optional[float] = None) -> Iterator[None]:
    path = update_root / "state" / LOCK_NAME
    path.parent.mkdir(parents=True, exist_ok=True)
    deadline = time.monotonic() + (OTHER_UPDATER_WAIT_SECONDS if seconds is None else seconds)
    with path.open("a+b") as handle:
        while not _try_lock(handle):
            if time.monotonic() >= deadline:
                raise UpdaterAtWork("Another update is still at work")
            time.sleep(0.2)
        yield


def _relaunch(launcher_path: Path, *, log_path: Optional[Path]) -> None:
    if sys.platform == "win32":
        # By its bare name: cmd reads "&" and "^" in the name of a folder as commands.
        command = ["cmd.exe", "/c", f".\\{launcher_path.name}"]
        creationflags = getattr(subprocess, "DETACHED_PROCESS", 0) | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
        subprocess.Popen(
            command,
            cwd=str(launcher_path.parent),
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            close_fds=True,
            creationflags=creationflags,
        )
    else:
        subprocess.Popen(
            ["bash", str(launcher_path)],
            cwd=str(launcher_path.parent),
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            close_fds=True,
            start_new_session=True,
        )
    _log(f"Relaunch requested via {launcher_path.name}", log_path=log_path)


def _unpack(pending: dict, extracted_root: Path, *, log_path: Optional[Path]) -> tuple[Path, dict, set[str], set[str]]:
    """Unpack the download: its folder, its manifest, and the files the old and the new version manage."""
    package_root = Path(pending["package_root"]).resolve()
    archive_path = Path(pending["archive_path"]).resolve()
    if extracted_root.exists():
        shutil.rmtree(extracted_root, ignore_errors=True)
    extracted_root.mkdir(parents=True, exist_ok=True)

    _log(f"Extracting {archive_path.name}", log_path=log_path)
    _extract_archive(archive_path, extracted_root, log_path=log_path)
    payload_root = _resolve_payload_root(extracted_root)
    if payload_root != extracted_root:
        _log(f"Normalized extracted payload root to {payload_root.name}", log_path=log_path)

    current_manifest = _load_manifest(package_root / INSTALLED_MANIFEST_RELATIVE_PATH)
    if not current_manifest["managed_paths"]:
        current_manifest = _load_manifest(package_root / PACKAGE_MANIFEST_RELATIVE_PATH)
    new_manifest = _load_manifest(payload_root / PACKAGE_MANIFEST_RELATIVE_PATH)
    # Old manifests may contain stale or buggy entries from previous versions.
    # Ignore invalid/protected paths there so an update never deletes runtime
    # state just because an older package manifest was wrong.
    old_paths = _extract_managed_paths(
        current_manifest,
        manifest_label="current manifest",
        reject_protected=False,
        reject_invalid=False,
        log_path=log_path,
    )
    # New manifests must be strict. If a release tries to manage `data/` or the
    # updater's own runtime folders, abort before any installed files change.
    new_paths = _extract_managed_paths(
        new_manifest,
        manifest_label="update manifest",
        reject_protected=True,
        reject_invalid=True,
        log_path=log_path,
    )
    return payload_root, new_manifest, old_paths, new_paths


def _install(pending: dict, manifest_path: Path, extracted_root: Path, *, log_path: Optional[Path]) -> None:
    """Bring the program folder to the new version, or leave it as it was and raise."""
    package_root = Path(pending["package_root"]).resolve()
    update_root = Path(pending["update_root"]).resolve()
    payload_root, new_manifest, old_paths, new_paths = _unpack(pending, extracted_root, log_path=log_path)

    # On Windows a name that changed only its capitals is one file: written, never removed.
    new_names = {path.casefold(): path for path in new_paths}
    obsolete = {
        path
        for path in old_paths - new_paths
        if not _is_one_file(package_root / path, package_root / new_names.get(path.casefold(), ""))
    }
    differing = {path for path in new_paths if not _is_same(payload_root / path, package_root / path)}
    touched = obsolete | differing | {INSTALLED_MANIFEST_NAME}
    backup_folder = _new_backup_folder(update_root, str(pending.get("target_version") or "latest"))
    backup = _back_up(package_root, touched, backup_folder, log_path=log_path)

    note_path = update_root / "state" / UNFINISHED_NAME
    # The place is told from the folder of the program: that one may be renamed or copied meanwhile.
    note = {
        "update_id": str(time.time_ns()),
        "version": str(pending.get("target_version") or ""),
        "backup": backup_folder.relative_to(update_root).as_posix(),
        "replaced": backup.replaced,
        "added": backup.added,
        "manifest": manifest_path.name,
    }
    _write_whole(note_path, json.dumps(note))
    try:
        _remove_obsolete_files(package_root, obsolete, log_path=log_path)
        _log("Copying updated application files into package root", log_path=log_path)
        copied_files = _copy_managed_files(payload_root, package_root, differing)
        _log(f"Copied {copied_files} managed file(s) into package root", log_path=log_path)
        # Last of all: from here on the update is whole, whatever becomes of the note.
        installed = {**new_manifest, "update_id": note["update_id"]}
        _write_whole(package_root / INSTALLED_MANIFEST_RELATIVE_PATH, json.dumps(installed, indent=2))
    except BaseException as exc:
        _log(f"Stopped half way: {exc}", log_path=log_path)
        # A full disk needs the room to put the old files back.
        shutil.rmtree(extracted_root, ignore_errors=True)
        left = _put_back(package_root, backup, log_path=log_path)
        if left:
            # The next start tries again, and still knows why the update failed.
            reason, file = _reason(exc)
            _write_whole(note_path, json.dumps({**note, "reason": reason, "file": file}))
        else:
            _drop(note_path, log_path=log_path)
        if not isinstance(exc, Exception):
            raise
        raise UpdateUndone(exc, left) from exc
    _drop(note_path, log_path=log_path)
    _sweep(package_root, touched, log_path=log_path)


def apply_update(manifest_path: Path) -> int:
    pending = _read_json(manifest_path)
    update_root = Path(pending["update_root"]).resolve()
    launcher_path = Path(pending["launcher_path"]).resolve()
    current_pid = int(pending["current_pid"])
    target_version = str(pending.get("target_version") or "latest")
    log_path = Path(str(pending.get("log_path") or update_root / "logs" / "update.log"))
    extracted_root = update_root / "worker" / f"extract-{int(time.time())}"

    with _one_at_a_time(update_root):
        if current_pid > 0:
            _log(f"Waiting for process {current_pid} to exit", log_path=log_path)
            _wait_for_pid_exit(current_pid, timeout_seconds=180, log_path=log_path)
        else:
            _log("No running app process was provided; applying update immediately", log_path=log_path)

        # A run before this one may have been cut off: the backup has to be of one whole version.
        cut_off = CutOffUpdate(Path(pending["package_root"]).resolve(), update_root, log_path, own=manifest_path.name)
        if cut_off.is_open():
            left = cut_off.repair()
            if left:
                raise FileNotReplaced(left[0], PermissionError(errno.EACCES, "still in use"))
        try:
            _install(pending, manifest_path, extracted_root, log_path=log_path)
        finally:
            shutil.rmtree(extracted_root, ignore_errors=True)

    # The new version stands: nothing from here on makes it a failure.
    _let_launchers_run(Path(pending["package_root"]).resolve())
    _drop(update_root / "state" / LAST_FAILURE_NAME, log_path=log_path)
    _drop(manifest_path, log_path=log_path)
    _log(f"Update to {target_version} applied successfully", log_path=log_path)
    if bool(pending.get("relaunch", True)) and launcher_path.exists():
        _relaunch(launcher_path, log_path=log_path)
    return 0


class CutOffUpdate:
    """An update that ended in the middle (power, a killed process), as its note on the disk tells it."""

    def __init__(self, package_root: Path, update_root: Path, log_path: Optional[Path], *, own: str = "") -> None:
        self.package_root = package_root
        self.state = update_root / "state"
        self.log_path = log_path
        self.own = own
        try:
            self.note = _read_json(self.state / UNFINISHED_NAME)
            for path in [*self.note["replaced"], *self.note["added"]]:
                if _is_protected_runtime_path(_safe_relative_path(path)) and path != INSTALLED_MANIFEST_NAME:
                    raise ValueError(f"{path} is no file of the program")
            folder = update_root / "backups" / Path(self.note["backup"]).name
            self.backup = Backup(folder, self.note["replaced"], self.note["added"])
        except FileNotFoundError:
            self.note = None
        except (OSError, ValueError, KeyError, TypeError) as exc:
            _log(f"The note of an update that was cut off cannot be read: {exc}", log_path=log_path)
            self.note = None

    def is_open(self) -> bool:
        """Whether files have to be put back. A note about anything else is settled here."""
        if self.note is None:
            return False
        if self._is_whole():
            self._forget()
            return False
        if _lost_copies(self.backup):
            _log("The copies of the old files are gone; the files stay as they are", log_path=self.log_path)
            self._tell(is_restored=False, is_news=False)
            self._forget()
            return False
        if not _still_new(self.package_root, self.backup):
            _sweep(self.package_root, [*self.backup.replaced, *self.backup.added], log_path=self.log_path)
            self._tell(is_restored=True, is_news=False)
            self._forget()
            return False
        return True

    def repair(self) -> list[str]:
        """Put the old version back; returns what could not be. Then the note stays for the next start."""
        _log(f"An update to {self.note['version']} was cut off; putting the old files back", log_path=self.log_path)
        left = _put_back(self.package_root, self.backup, log_path=self.log_path)
        self._tell(is_restored=not left, is_news=True)
        if not left:
            self._forget()
        return left

    def _is_whole(self) -> bool:
        try:
            installed = _read_json(self.package_root / INSTALLED_MANIFEST_RELATIVE_PATH)
        except (OSError, ValueError):
            return False
        return installed.get("update_id") == self.note["update_id"]

    def _tell(self, *, is_restored: bool, is_news: bool) -> None:
        if not is_news and (self.state / LAST_FAILURE_NAME).exists():
            return
        _write_failure(
            self.state.parent,
            version=self.note["version"],
            reason=self.note.get("reason", "interrupted"),
            file=self.note.get("file", ""),
            is_restored=is_restored,
        )

    def _forget(self) -> None:
        # The desktop program waits as long as this one is there.
        if self.note["manifest"] != self.own:
            _drop(self.state / Path(self.note["manifest"]).name, log_path=self.log_path)
        _drop(self.state / UNFINISHED_NAME, log_path=self.log_path)


def _batch_launcher(package_root: Path) -> str:
    """The name of the .bat this program was started by, "" for every other way."""
    name = Path(os.environ.get(LAUNCHER_ENV) or "").name
    is_batch = sys.platform == "win32" and name.lower().endswith(".bat") and (package_root / name).is_file()
    return name if is_batch else ""


def _let_launchers_run(package_root: Path) -> None:
    """An update is a zip, which does not say that a file may be run: ``./run.sh`` was refused after one."""
    if sys.platform == "win32" or not (package_root / PACKAGE_MANIFEST_RELATIVE_PATH).is_file():
        return
    for name in LINUX_LAUNCHERS:
        launcher = package_root / name
        try:
            if launcher.is_file() and not os.access(launcher, os.X_OK):
                launcher.chmod(launcher.stat().st_mode | 0o111)
        except OSError as exc:
            _log(f"Start it with: bash {name} ({exc})")


def _start_again() -> int:
    if sys.platform != "win32":
        os.execv(sys.executable, [sys.executable, *sys.orig_argv[1:]])
    return RESTART_EXIT_CODE


def settle_before_start(package_root: Path) -> Optional[int]:
    """For ``main.py``, before it loads anything else: the code to end with, or None to go on.

    No file of a running program is replaced: while an updater is at work the
    program does not start beside it, and what a cut off update left is put back
    before the first module is read.
    """
    # Here too, not only after an update: the updaters up to 3.12.0 do not do it.
    _let_launchers_run(package_root)
    # Taken away, so that the updates this program starts later do not inherit it.
    if os.environ.pop(TRIED_ENV, None):
        return None
    update_root = Path(os.environ.get("SD_IMAGE_SORTER_UPDATE_DIR") or package_root / "update")
    log_path = update_root / "logs" / "update.log"
    launcher = _batch_launcher(package_root)
    try:
        if _is_updater_at_work(update_root):
            _log("An update is being installed. The program opens by itself when it is done.")
            if launcher:
                return 0
            with _one_at_a_time(update_root, seconds=START_WAIT_SECONDS):
                pass
            return _start_again()
        cut_off = CutOffUpdate(package_root, update_root, log_path)
        if not cut_off.is_open():
            return None
        if launcher:
            _log("Finishing an update that was cut off. The program opens by itself in a moment.")
            _finish_in_own_process(package_root, launcher)
            return 0
        before = len(_still_new(package_root, cut_off.backup))
        with _one_at_a_time(update_root, seconds=START_WAIT_SECONDS):
            left = cut_off.repair()
        # Only after something changed: a file that stays in use must not start the program for ever.
        return _start_again() if len(left) < before else None
    except UpdaterAtWork:
        _log("The update is still being installed. Start the program again in a few minutes.", log_path=log_path)
        return 1
    except (OSError, ValueError, KeyError, TypeError) as exc:
        # The program still opens: half of it may work, and the page can lead to the full package.
        _log(f"Could not finish the update that was cut off: {exc}", log_path=log_path)
        return None


def _finish_in_own_process(package_root: Path, launcher: str) -> None:
    command = [sys.executable, str(Path(__file__).resolve()), "--finish", str(package_root)]
    subprocess.Popen(
        [*command, "--launcher", launcher, "--wait-for", str(os.getpid())],
        cwd=str(package_root),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        close_fds=True,
        creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP,
    )


def finish_and_open(package_root: Path, launcher: str, starting_pid: int) -> int:
    """Put the old files back while nothing of the program runs, then open it again."""
    update_root = Path(os.environ.get("SD_IMAGE_SORTER_UPDATE_DIR") or package_root / "update")
    log_path = update_root / "logs" / "update.log"
    try:
        _wait_for_pid_exit(starting_pid, timeout_seconds=60, log_path=log_path)
        with _one_at_a_time(update_root):
            cut_off = CutOffUpdate(package_root, update_root, log_path)
            if cut_off.is_open():
                cut_off.repair()
    except (OSError, ValueError, KeyError, TypeError) as exc:
        _log(f"Could not finish the update that was cut off: {exc}", log_path=log_path)
    # Once is enough: the start that follows opens the program as it is.
    os.environ[TRIED_ENV] = "1"
    _relaunch(package_root / Path(launcher).name, log_path=log_path)
    return 0


def restart_only(manifest_path: Path) -> int:
    """Relaunch the app without touching a single installed file.

    Same wait-then-relaunch dance as ``apply_update``, minus the patching. The
    caller (an in-app "Restart now" button) writes the manifest, spawns this
    worker detached, and then exits; we wait for that PID to disappear so the
    launcher does not race the old process for the port.
    """
    pending = _read_json(manifest_path)
    launcher_path = Path(pending["launcher_path"]).resolve()
    current_pid = int(pending.get("current_pid") or 0)
    log_path = Path(str(pending.get("log_path"))) if pending.get("log_path") else None
    package_root_raw = pending.get("package_root")
    if package_root_raw:
        try:
            launcher_path.relative_to(Path(str(package_root_raw)).resolve())
        except (OSError, ValueError):
            _log(
                f"Launcher {launcher_path} is outside the package root; refusing restart",
                log_path=log_path,
            )
            return 1

    if current_pid > 0:
        _log(f"Waiting for process {current_pid} to exit before restart", log_path=log_path)
        _wait_for_pid_exit(current_pid, timeout_seconds=180, log_path=log_path)

    manifest_path.unlink(missing_ok=True)

    if not launcher_path.is_file():
        _log(f"Launcher {launcher_path} is gone; cannot restart", log_path=log_path)
        return 1
    _relaunch(launcher_path, log_path=log_path)
    return 0


def _reason(exc: BaseException) -> tuple[str, str]:
    """The kind of failure in a word the page knows, and the file it was about."""
    if isinstance(exc, UpdateUndone):
        return _reason(exc.cause)
    if isinstance(exc, FileNotReplaced):
        return _reason(exc.cause)[0], exc.relative
    if isinstance(exc, AppStillRunning):
        return "still_running", ""
    if isinstance(exc, OSError):
        if exc.errno == errno.ENOSPC or getattr(exc, "winerror", None) in _WINDOWS_DISK_FULL:
            return "disk_full", ""
        if isinstance(exc, PermissionError):
            return "file_locked", ""
    return "other", ""


def _write_failure(update_root: Path, *, version: str, reason: str, is_restored: bool, file: str = "") -> None:
    """Leave the reason for the page: this worker has no window of its own."""
    record = {"version": version, "at": time.time(), "reason": reason, "file": file, "is_restored": is_restored}
    _write_whole(update_root / "state" / LAST_FAILURE_NAME, json.dumps(record, indent=2))


def _keep_failure(pending: dict, exc: Exception) -> None:
    reason, name = _reason(exc)
    _write_failure(
        Path(pending["update_root"]),
        version=str(pending.get("target_version") or ""),
        reason=reason,
        file=name,
        is_restored=not (isinstance(exc, UpdateUndone) and exc.left),
    )


def _open_old_version(pending: dict, exc: Exception, *, log_path: Optional[Path]) -> None:
    """The program closed for the update: open it again, whatever became of the update."""
    launcher_path = Path(str(pending.get("launcher_path") or ""))
    if pending.get("relaunch", True) and not isinstance(exc, AppStillRunning) and launcher_path.is_file():
        _relaunch(launcher_path, log_path=log_path)


def _finish_failed_update(manifest_path: Path, exc: Exception) -> None:
    pending = _read_json(manifest_path)
    log_path = Path(str(pending.get("log_path"))) if pending.get("log_path") else None
    for step in (
        lambda: _keep_failure(pending, exc),
        lambda: _open_old_version(pending, exc, log_path=log_path),
    ):
        try:
            step()
        except Exception as problem:
            _log(f"After the failed update: {problem}", log_path=log_path)


def _mark_failed_for_shell(manifest_path: Path) -> None:
    """Rename a failed shell-managed update's manifest so the desktop shell stops waiting for it.

    The shell waits while ``update/state/pending-update-*.json`` exists; a
    failed worker would otherwise leave it there and keep the shell waiting.
    """
    try:
        if _read_json(manifest_path).get("shell_managed"):
            manifest_path.replace(manifest_path.with_name(manifest_path.name + ".failed"))
    except Exception:
        return


def main() -> int:
    parser = argparse.ArgumentParser(description="Apply a staged SD Image Sorter update")
    task = parser.add_mutually_exclusive_group(required=True)
    task.add_argument("--manifest", help="Path to the pending update manifest")
    task.add_argument("--finish", metavar="FOLDER", help="Put back what a cut off update left in this program folder")
    parser.add_argument("--launcher", default="", help="With --finish: the launcher to open afterwards")
    parser.add_argument("--wait-for", type=int, default=0, help="With --finish: the process that has to end first")
    parser.add_argument(
        "--restart-only",
        action="store_true",
        help="Relaunch the app without applying any update payload.",
    )
    args = parser.parse_args()
    if args.finish:
        return finish_and_open(Path(args.finish).resolve(), args.launcher, args.wait_for)

    manifest_path = Path(args.manifest).resolve()
    try:
        if args.restart_only:
            return restart_only(manifest_path)
        return apply_update(manifest_path)
    except Exception as exc:
        log_path = None
        try:
            payload = _read_json(manifest_path)
            log_path = Path(str(payload.get("log_path"))) if payload.get("log_path") else None
        except Exception:
            log_path = None
        _log(f"Update worker failed: {exc}", log_path=log_path)
        if not args.restart_only and manifest_path.is_file():
            _finish_failed_update(manifest_path, exc)
        _mark_failed_for_shell(manifest_path)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
