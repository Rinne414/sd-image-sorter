"""
Helpers for resolving indexed source image paths across Windows and POSIX runtimes.
"""
import os
import re
from functools import lru_cache
from pathlib import PurePosixPath, PureWindowsPath
from typing import Dict, List, Optional, Tuple

from utils.path_validation import normalize_user_path


WINDOWS_DRIVE_PATH_RE = re.compile(r"^[A-Za-z]:(?:[\\/]|$)")
POSIX_MNT_DRIVE_PATH_RE = re.compile(r"^/mnt/([A-Za-z])(?:/(.*))?$")
SQLITE_ASCII_LOWER_TABLE = str.maketrans(
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    "abcdefghijklmnopqrstuvwxyz",
)


class IndexedPathAccessError(OSError):
    """Raised when cleanup cannot distinguish a missing path from an I/O failure."""

    def __init__(self, path: str, cause: OSError | ValueError):
        self.path = path
        self.cause = cause
        super().__init__(
            f"Cannot determine whether indexed image path exists at '{path}': {cause}"
        )


def _looks_windows_style_path(raw_path: str) -> bool:
    text = str(raw_path or "").strip()
    return bool(
        WINDOWS_DRIVE_PATH_RE.match(text)
        or text.startswith("\\\\")
        or text.startswith("//")
    )


def _is_indexed_absolute_path(raw_path: str) -> bool:
    text = str(raw_path or "").strip()
    if not text:
        return False
    return text.startswith("/") or _looks_windows_style_path(text) or os.path.isabs(text)


# A scan asks this about two dozen times for the same picture.
@lru_cache(maxsize=4096)
def _normalize_windows_style_path(raw_path: str) -> str:
    pure_path = PureWindowsPath(str(raw_path or "").strip())
    if pure_path.drive and len(pure_path.drive) == 2 and pure_path.drive[1] == ":":
        anchor = f"{pure_path.drive[0].upper()}:{pure_path.root}"
        return str(PureWindowsPath(anchor or pure_path.drive.upper(), *pure_path.parts[1:]))
    return str(pure_path)


def _paths_match_for_runtime(candidate_path: str, real_path: str) -> bool:
    """Compare runtime paths without treating Windows case normalization as a symlink."""
    return os.path.normcase(os.path.normpath(real_path)) == os.path.normcase(os.path.normpath(candidate_path))


def translate_posix_mnt_path_to_windows_drive(raw_path: str) -> Optional[str]:
    """Translate /mnt/<drive>/... paths back to a Windows drive path."""
    text = str(raw_path or "").strip().replace("\\", "/")
    if not text:
        return None

    match = POSIX_MNT_DRIVE_PATH_RE.match(text)
    if not match:
        return None

    drive = match.group(1).upper()
    remainder = match.group(2) or ""
    parts = [part for part in remainder.split("/") if part]
    return str(PureWindowsPath(f"{drive}:\\", *parts))


def _translate_windows_drive_path_to_posix_indexed(raw_path: str) -> Optional[str]:
    """Translate an indexed Windows drive path without consulting the host OS."""
    text = str(raw_path or "").strip()
    if not WINDOWS_DRIVE_PATH_RE.match(text):
        return None

    windows_path = PureWindowsPath(text)
    drive = windows_path.drive.rstrip(":")
    if len(drive) != 1 or not drive.isalpha():
        return None

    return str(PurePosixPath("/mnt", drive.lower(), *windows_path.parts[1:]))


def indexed_path_for_runtime(
    indexed_path: Optional[str],
    runtime_os_name: str,
) -> str:
    """Translate a stored indexed path to the requested runtime representation."""
    normalized = normalize_indexed_image_path(indexed_path)
    if runtime_os_name == "nt":
        return translate_posix_mnt_path_to_windows_drive(normalized) or normalized
    return _translate_windows_drive_path_to_posix_indexed(normalized) or normalized


def normalize_indexed_image_path(path: Optional[str]) -> str:
    """Normalize stored image paths without rewriting them to the current host style."""
    text = str(path or "").strip()
    if not text:
        return text

    if _looks_windows_style_path(text):
        return _normalize_windows_style_path(text)

    normalized = text.replace("\\", "/")
    return str(PurePosixPath(normalized))


def is_case_insensitive_indexed_path(path: Optional[str]) -> bool:
    """Return True when the indexed path represents a Windows-style location."""
    normalized = normalize_indexed_image_path(path)
    if not normalized:
        return False
    return _looks_windows_style_path(normalized) or bool(translate_posix_mnt_path_to_windows_drive(normalized))


def indexed_image_path_match_key(path: Optional[str]) -> str:
    """Build a lookup key that folds Windows-path case without mutating stored rows."""
    normalized = normalize_indexed_image_path(path)
    if not normalized:
        return normalized
    if is_case_insensitive_indexed_path(normalized):
        return indexed_image_path_casefold(normalized)
    return normalized


def indexed_image_path_casefold(path: Optional[str]) -> str:
    """Return the canonical Unicode case-folded key used by SQLite path joins."""
    normalized = normalize_indexed_image_path(path)
    if not normalized:
        return normalized
    windows_drive_path = translate_posix_mnt_path_to_windows_drive(normalized)
    canonical = windows_drive_path or normalized
    return canonical.casefold()


def indexed_image_path_casefold_prefix(path_prefix: Optional[str]) -> str:
    """Return a canonical case-folded folder prefix with its separator intact."""
    raw_prefix = str(path_prefix or "")
    separator = "\\" if is_case_insensitive_indexed_path(raw_prefix) else "/"
    trimmed = raw_prefix.rstrip("\\/")
    path_key = indexed_image_path_casefold(trimmed)
    if not path_key:
        return separator
    trimmed_key = path_key.rstrip("\\/")
    return f"{trimmed_key}{separator}"


def indexed_image_path_sqlite_lower(path: Optional[str]) -> str:
    """Return the key produced by SQLite's built-in ASCII-only lower()."""
    return str(path or "").translate(SQLITE_ASCII_LOWER_TABLE)


def indexed_image_path_needs_unicode_casefold(path: Optional[str]) -> bool:
    """Return whether case-insensitive matching needs more than SQLite lower()."""
    text = str(path or "")
    return any(
        ord(character) > 127 and character.lower() != character.upper()
        for character in text
    )


def indexed_image_path_legacy_keys(path: Optional[str]) -> List[str]:
    """Return path keys written by the pre-canonical Python and SQLite writers."""
    raw = str(path or "").strip()
    normalized = normalize_indexed_image_path(raw)
    keys: List[str] = []
    for candidate in (raw, normalized):
        if not candidate:
            continue
        for key in (
            candidate.lower(),
            indexed_image_path_sqlite_lower(candidate),
            indexed_image_path_casefold(candidate),
        ):
            if key not in keys:
                keys.append(key)
    return keys


def _indexed_path_representation_key(path: Optional[str]) -> str:
    """Deduplicate equivalent spellings without merging runtime path forms."""
    normalized = normalize_indexed_image_path(path)
    if not normalized:
        return normalized
    if is_case_insensitive_indexed_path(normalized):
        return normalized.casefold()
    return normalized


def build_indexed_image_lookup_candidates(primary_path: str) -> List[str]:
    """Build equivalent stored-path candidates for cross-runtime DB lookups."""
    normalized_primary = normalize_indexed_image_path(primary_path)
    if not normalized_primary:
        return []

    candidates: List[str] = []
    seen: set[str] = set()

    def add(candidate: Optional[str]) -> None:
        normalized_candidate = normalize_indexed_image_path(candidate)
        match_key = _indexed_path_representation_key(normalized_candidate)
        if not normalized_candidate or match_key in seen:
            return
        seen.add(match_key)
        candidates.append(normalized_candidate)

    add(normalized_primary)

    translated_posix = _translate_windows_drive_path_to_posix_indexed(normalized_primary)
    if translated_posix:
        add(translated_posix)

    translated_windows = translate_posix_mnt_path_to_windows_drive(normalized_primary)
    if translated_windows:
        add(translated_windows)

    if _looks_windows_style_path(normalized_primary):
        add(normalized_primary.replace("\\", "/"))
    elif "/" in normalized_primary and not normalized_primary.startswith("/"):
        add(normalized_primary.replace("/", "\\"))

    raw_path = str(primary_path or "").strip()
    if raw_path and raw_path != normalized_primary:
        add(raw_path)

    return candidates


def _indexed_path_separator(normalized_path: str) -> str:
    """Return the canonical separator for a normalized indexed path."""
    return "\\" if _looks_windows_style_path(normalized_path) else "/"


def build_indexed_folder_scope_query_patterns(folder_path: str) -> List[Tuple[str, str]]:
    """Build equivalent exact/prefix patterns for folder-scope DB lookups."""
    normalized_folder = normalize_indexed_image_path(folder_path)
    if not normalized_folder:
        return []

    patterns: List[Tuple[str, str]] = []
    seen: set[Tuple[str, str]] = set()

    for candidate in build_indexed_image_lookup_candidates(normalized_folder):
        separator = _indexed_path_separator(candidate)
        exact = candidate.rstrip("\\/") or separator
        prefix = exact.rstrip("\\/") + separator
        pattern = (exact, prefix)
        if pattern in seen:
            continue
        seen.add(pattern)
        patterns.append(pattern)

    return patterns


def is_indexed_image_path_in_folder_scope(
    image_path: Optional[str],
    folder_path: str,
    *,
    recursive: bool = True,
) -> bool:
    """Return True when an indexed image path falls under the given folder scope."""
    normalized_image = normalize_indexed_image_path(image_path)
    if not normalized_image:
        return False

    for exact_folder, folder_prefix in build_indexed_folder_scope_query_patterns(folder_path):
        if is_case_insensitive_indexed_path(exact_folder):
            image_key = indexed_image_path_casefold(normalized_image)
            exact_key = indexed_image_path_casefold(exact_folder)
            prefix_key = indexed_image_path_casefold_prefix(folder_prefix)
        else:
            image_key = normalized_image
            exact_key = exact_folder
            prefix_key = folder_prefix

        if image_key == exact_key:
            return True
        if not image_key.startswith(prefix_key):
            continue
        if recursive:
            return True

        remainder = image_key[len(prefix_key):]
        if remainder and "\\" not in remainder and "/" not in remainder:
            return True

    return False


def build_indexed_image_path_candidates(primary_path: str, *, backend_file: str) -> List[str]:
    """Build candidate filesystem paths for an indexed image source."""
    normalized_primary = normalize_indexed_image_path(primary_path)
    if not normalized_primary:
        return []

    candidates: List[str] = []
    seen: set[str] = set()

    def add(candidate: Optional[str]) -> None:
        text = str(candidate or "").strip()
        if not text:
            return
        key = _indexed_path_representation_key(text)
        if key in seen:
            return
        seen.add(key)
        candidates.append(text)

    for candidate in build_indexed_image_lookup_candidates(normalized_primary):
        add(candidate)

    backend_root = os.path.dirname(os.path.dirname(os.path.abspath(backend_file)))
    project_root = os.path.dirname(backend_root)
    absoluteish = _is_indexed_absolute_path(normalized_primary)
    if not absoluteish:
        relative_path = normalized_primary
        add(os.path.join(backend_root, relative_path))
        add(os.path.join(project_root, relative_path))
    else:
        # Older rows may have been absolutized from the wrong working directory.
        # When that happens, try swapping between project-root-relative and
        # backend-root-relative layouts before giving up.
        for absolute_candidate in build_indexed_image_lookup_candidates(normalized_primary):
            runtime_candidate = normalize_user_path(absolute_candidate)
            if not runtime_candidate or not os.path.isabs(runtime_candidate):
                continue

            candidate_path = os.path.abspath(runtime_candidate)
            try:
                relative_to_project = os.path.relpath(candidate_path, project_root)
                if not relative_to_project.startswith(".."):
                    add(os.path.join(backend_root, relative_to_project))
            except ValueError:
                pass

            try:
                relative_to_backend = os.path.relpath(candidate_path, backend_root)
                if not relative_to_backend.startswith(".."):
                    add(os.path.join(project_root, relative_to_backend))
            except ValueError:
                pass

    return candidates


def resolve_existing_indexed_image_path(
    primary_path: str,
    *,
    backend_file: str,
    allow_symlink: bool = False,
    folder_realpaths: Optional[Dict[str, str]] = None,
) -> Optional[str]:
    """Resolve an indexed image path to an existing absolute path.

    ``folder_realpaths``: a caller checking many pictures (a gallery page checks
    about 200) passes one dict, and each folder's real path is looked up once.
    The file itself is never a link here (``islink`` refuses it first), so its
    real path is its folder's real path plus its name; on Windows realpath
    opens every file it is given, most of a page's time at 100,000 pictures.
    """

    def real_path(candidate_path: str) -> str:
        if folder_realpaths is None:
            return os.path.realpath(candidate_path)
        folder, name = os.path.split(candidate_path)
        real_folder = folder_realpaths.get(folder)
        if real_folder is None:
            real_folder = os.path.realpath(folder)
            folder_realpaths[folder] = real_folder
        return os.path.join(real_folder, name)

    def accept(candidate: str) -> Optional[str]:
        candidate_path = os.path.abspath(normalize_user_path(candidate))
        if not os.path.exists(candidate_path):
            return None
        if not allow_symlink:
            if os.path.islink(candidate_path):
                return None
            if not _paths_match_for_runtime(candidate_path, real_path(candidate_path)):
                return None
        return candidate_path

    # The stored path is the first candidate and almost always still exists as
    # written. Try it alone before building the case / drive / layout variants,
    # which cost about 1 ms per image on every gallery page.
    first = normalize_indexed_image_path(primary_path)
    if first:
        try:
            found = accept(first)
        except OSError:
            found = None
        if found:
            return found
    for candidate in build_indexed_image_path_candidates(primary_path, backend_file=backend_file):
        try:
            found = accept(candidate)
        except OSError:
            continue
        if found:
            return found
    return None


def resolve_indexed_image_path_for_cleanup(
    primary_path: str,
    *,
    backend_file: str,
) -> Optional[str]:
    """Resolve a cleanup target, returning None only when every candidate is missing."""
    first_access_error: Optional[tuple[str, OSError | ValueError]] = None
    for candidate in build_indexed_image_path_candidates(
        primary_path,
        backend_file=backend_file,
    ):
        try:
            candidate_path = os.path.abspath(normalize_user_path(candidate))
            os.stat(candidate_path)
            return candidate_path
        except (FileNotFoundError, NotADirectoryError):
            continue
        except (OSError, ValueError) as exc:
            if first_access_error is None:
                first_access_error = (str(candidate), exc)

    if first_access_error is not None:
        candidate, cause = first_access_error
        raise IndexedPathAccessError(candidate, cause) from cause
    return None
