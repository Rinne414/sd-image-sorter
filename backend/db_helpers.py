"""
Pure helper functions for the database layer.

These functions perform path normalization, prompt/LoRA token extraction,
row coercion, and source-fingerprint/derived-state predicates. They never open
a database connection (``get_db``) themselves; cursor-taking mutators that issue
SQL live in the write module instead.

Depends only on :mod:`db_core` (for the prompt-mode constants) plus stdlib and
``utils`` helpers, keeping it low in the dependency graph.
"""
import sqlite3
import json
import logging
import re
from typing import Optional, List, Dict, Any, Tuple

from utils.source_paths import (
    build_indexed_folder_scope_query_patterns,
    build_indexed_image_lookup_candidates,
    indexed_image_path_casefold,
    indexed_image_path_casefold_prefix,
    indexed_image_path_needs_unicode_casefold,
    indexed_image_path_sqlite_lower,
    is_case_insensitive_indexed_path,
    normalize_indexed_image_path,
)
from utils.model_names import (
    normalize_checkpoint_name as _normalize_checkpoint_name,
)
from db_core import (
    PROMPT_MATCH_MODE_EXACT,
    VALID_PROMPT_MATCH_MODES,
)


logger = logging.getLogger(__name__)


def _normalize_indexed_image_path(path: Optional[str]) -> str:
    """Normalize image paths consistently across Windows and POSIX runtimes."""
    return normalize_indexed_image_path(path)


def _favorite_image_ids_query() -> str:
    """Build indexed exact and canonical Favorites joins for the active library."""
    from library_context import current_library_sql

    lib_sql, _params = current_library_sql("i.library_id")
    return f"""
        SELECT i.id, f.added_at
        FROM favorite_paths f
        CROSS JOIN images i
        WHERE f.match_case = 1 AND i.path = f.path_key AND {lib_sql}
        UNION ALL
        SELECT i.id, f.added_at
        FROM favorite_paths f
        CROSS JOIN image_path_identities p
            INDEXED BY idx_image_path_identities_path_key
        CROSS JOIN images i
        WHERE f.match_case = 0
          AND p.path_key = f.path_key
          AND i.id = p.image_id
          AND {lib_sql}
    """


def _favorite_image_ids_params() -> tuple:
    """Bind parameters for :func:`_favorite_image_ids_query` (one per UNION arm)."""
    from library_context import current_library_sql

    _sql, params = current_library_sql("i.library_id")
    return params + params


def _prefix_range_end(prefix: str) -> str:
    """Return the exclusive B-tree upper bound for a path prefix."""
    if not prefix:
        raise ValueError("Cannot build a range for an empty path prefix")
    return f"{prefix[:-1]}{chr(ord(prefix[-1]) + 1)}"


def _prefix_range_clause(
    column: str,
    prefixes: List[str],
) -> Tuple[str, List[str]]:
    """Build indexed half-open ranges for literal path prefixes."""
    clauses = [f"({column} >= ? AND {column} < ?)" for _ in prefixes]
    params = [
        bound
        for prefix in prefixes
        for bound in (prefix, _prefix_range_end(prefix))
    ]
    return " OR ".join(clauses), params


def _path_query_match_clause(paths: List[str]) -> Tuple[str, List[str]]:
    """Build a SQL clause plus candidate list for equivalent indexed paths."""
    normalized_paths = [_normalize_indexed_image_path(path) for path in paths if path]
    if not normalized_paths:
        return "", []

    candidates: List[str] = []
    seen: set[str] = set()
    lower_candidates: List[str] = []
    seen_lower: set[str] = set()
    casefold_candidates: List[str] = []
    seen_casefold: set[str] = set()
    for path in normalized_paths:
        for candidate in build_indexed_image_lookup_candidates(path):
            if candidate not in seen:
                seen.add(candidate)
                candidates.append(candidate)
            if not is_case_insensitive_indexed_path(candidate):
                continue
            lower_key = indexed_image_path_sqlite_lower(candidate)
            if lower_key not in seen_lower:
                seen_lower.add(lower_key)
                lower_candidates.append(lower_key)
            if not indexed_image_path_needs_unicode_casefold(candidate):
                continue
            casefold_key = indexed_image_path_casefold(candidate)
            if casefold_key not in seen_casefold:
                seen_casefold.add(casefold_key)
                casefold_candidates.append(casefold_key)

    clauses: List[str] = []
    params: List[str] = []
    if candidates:
        placeholders = ",".join("?" * len(candidates))
        clauses.append(f"path IN ({placeholders})")
        params.extend(candidates)
    if lower_candidates:
        placeholders = ",".join("?" * len(lower_candidates))
        clauses.append(f"LOWER(path) IN ({placeholders})")
        params.extend(lower_candidates)
    if casefold_candidates:
        placeholders = ",".join("?" * len(casefold_candidates))
        clauses.append(
            "id IN (SELECT image_id FROM image_path_identities "
            f"WHERE path_key IN ({placeholders}))"
        )
        params.extend(casefold_candidates)

    if not clauses:
        return "", []

    return " OR ".join(clauses), params


def _folder_scope_query_match_clause(
    folder_path: str, column: str = "path"
) -> Tuple[str, List[str]]:
    """Build a SQL clause plus patterns for equivalent indexed folder scopes.

    ``column`` lets callers qualify the path column (e.g. ``i.path`` for the
    aliased gallery list/count queries); it defaults to a bare ``path`` so the
    existing reconnect-missing-files callers are unchanged.
    """
    patterns = build_indexed_folder_scope_query_patterns(folder_path)
    if not patterns:
        return "", []

    exact_candidates: List[str] = []
    exact_lower_candidates: List[str] = []
    prefix_candidates: List[str] = []
    prefix_lower_candidates: List[str] = []
    exact_casefold_candidates: List[str] = []
    prefix_casefold_candidates: List[str] = []
    seen_exact: set[str] = set()
    seen_prefix: set[str] = set()
    seen_exact_lower: set[str] = set()
    seen_prefix_lower: set[str] = set()
    seen_exact_casefold: set[str] = set()
    seen_prefix_casefold: set[str] = set()

    for exact, prefix in patterns:
        if exact not in seen_exact:
            seen_exact.add(exact)
            exact_candidates.append(exact)
        if prefix not in seen_prefix:
            seen_prefix.add(prefix)
            prefix_candidates.append(prefix)

        if is_case_insensitive_indexed_path(exact):
            exact_lower_key = indexed_image_path_sqlite_lower(exact)
            if exact_lower_key not in seen_exact_lower:
                seen_exact_lower.add(exact_lower_key)
                exact_lower_candidates.append(exact_lower_key)
            if indexed_image_path_needs_unicode_casefold(exact):
                exact_casefold_key = indexed_image_path_casefold(exact)
                if exact_casefold_key not in seen_exact_casefold:
                    seen_exact_casefold.add(exact_casefold_key)
                    exact_casefold_candidates.append(exact_casefold_key)
        if is_case_insensitive_indexed_path(prefix):
            prefix_lower_key = indexed_image_path_sqlite_lower(prefix)
            if prefix_lower_key not in seen_prefix_lower:
                seen_prefix_lower.add(prefix_lower_key)
                prefix_lower_candidates.append(prefix_lower_key)
            if indexed_image_path_needs_unicode_casefold(prefix):
                prefix_casefold_key = indexed_image_path_casefold_prefix(prefix)
                if prefix_casefold_key not in seen_prefix_casefold:
                    seen_prefix_casefold.add(prefix_casefold_key)
                    prefix_casefold_candidates.append(prefix_casefold_key)

    clauses: List[str] = []
    params: List[str] = []
    if exact_candidates:
        placeholders = ",".join("?" * len(exact_candidates))
        clauses.append(f"{column} IN ({placeholders})")
        params.extend(exact_candidates)
    if prefix_candidates:
        range_clause, range_params = _prefix_range_clause(column, prefix_candidates)
        clauses.append(f"({range_clause})")
        params.extend(range_params)
    if exact_lower_candidates:
        placeholders = ",".join("?" * len(exact_lower_candidates))
        clauses.append(f"LOWER({column}) IN ({placeholders})")
        params.extend(exact_lower_candidates)
    if prefix_lower_candidates:
        range_clause, range_params = _prefix_range_clause(
            f"LOWER({column})",
            prefix_lower_candidates,
        )
        clauses.append(f"({range_clause})")
        params.extend(range_params)
    identity_clauses: List[str] = []
    identity_params: List[str] = []
    if exact_casefold_candidates:
        placeholders = ",".join("?" * len(exact_casefold_candidates))
        identity_clauses.append(f"p.path_key IN ({placeholders})")
        identity_params.extend(exact_casefold_candidates)
    if prefix_casefold_candidates:
        range_clause, range_params = _prefix_range_clause(
            "p.path_key",
            prefix_casefold_candidates,
        )
        identity_clauses.append(f"({range_clause})")
        identity_params.extend(range_params)
    if identity_clauses:
        clauses.append(
            f"{column} IN ("
            "SELECT identity_images.path "
            "FROM image_path_identities p "
            "INDEXED BY idx_image_path_identities_path_key "
            "JOIN images identity_images ON identity_images.id = p.image_id "
            f"WHERE {' OR '.join(identity_clauses)}"
            ")"
        )
        params.extend(identity_params)

    if not clauses:
        return "", []

    return " OR ".join(clauses), params


def _ensure_content_fingerprint_value(
    cursor: sqlite3.Cursor,
    image_id: int,
    content_fingerprint: Optional[str],
) -> Optional[str]:
    """Return a usable content fingerprint, computing it on demand if needed."""
    normalized = _normalize_content_fingerprint(content_fingerprint)
    if normalized:
        return normalized

    row = cursor.execute(
        "SELECT path, content_fingerprint FROM images WHERE id = ?",
        (image_id,),
    ).fetchone()
    if not row:
        return None

    existing = _normalize_content_fingerprint(row["content_fingerprint"])
    if existing:
        return existing

    try:
        from image_fingerprint import compute_image_content_fingerprint
        from utils.source_paths import resolve_existing_indexed_image_path

        resolved_path = resolve_existing_indexed_image_path(row["path"], backend_file=__file__)
        if not resolved_path:
            return None
        return compute_image_content_fingerprint(resolved_path)
    except Exception as exc:
        # Log so a recurring fingerprint failure (e.g., corrupt image, missing PIL backend)
        # is visible to operators. Returning None keeps callers' contract intact, but the
        # warning ensures stale derived-state caches do not get masked silently.
        logger.warning(
            "Could not compute content fingerprint for image_id=%s: %s",
            image_id,
            exc,
        )
        return None


# Text-presence predicates, defined once because two layers must agree on them:
# the L3 repair job (services/metadata_repair_service.py) decides what a recovery
# run can still change, and the library-health facets decide what the user is
# told needs attention. They disagreed once already — migration 042 gave sidecar
# text its own column, so "no prompt" stopped meaning "no text" — and the result
# was a panel reporting thousands of permanent problems with a repair that could
# not clear them.
#
# Bare column tests with NO population guard: every caller adds its own, so the
# guard stays visible at the call site. All of them use COALESCE(is_readable, 1)
# = 1 today, but keeping it out of these constants is what lets a caller state
# its population once, next to the query, instead of inheriting one invisibly.
NO_PROMPT_SQL = "(prompt IS NULL OR TRIM(prompt) = '')"
NO_SIDECAR_CAPTION_SQL = "(sidecar_caption IS NULL OR TRIM(sidecar_caption) = '')"
# "No text at all": neither an SD generation prompt nor a sidecar caption. This
# is the counter a recovery run actually drives to zero, so it — not
# NO_PROMPT_SQL — is what may be reported as a problem to fix. A missing prompt
# legitimately stays missing forever for an image Stable Diffusion never made.
MISSING_TEXT_SQL = f"{NO_PROMPT_SQL} AND {NO_SIDECAR_CAPTION_SQL}"

# Generator ids the metadata parser records when no SD tool claimed the image:
# "unknown" means nothing was found, "others" means text was found but no
# detector recognized it (metadata_parser/__init__.py). The distinction decides
# whether an empty SD column is a gap or simply the truth: a checkpoint is
# missing from a WebUI render, but an image Stable Diffusion never made has no
# checkpoint to miss. Defined here because two layers must agree — Prompt Lab's
# empty-panel reasons (services/prompt_service.py) and the library-health
# facets — and a second spelling is how those two drift apart.
UNATTRIBUTED_GENERATORS = ("unknown", "others")
# "Some generator claimed this image." Literal-interpolated rather than
# parameterized so any query can drop it in without threading params through;
# the values are this module's own constants, never user input.
SD_ATTRIBUTED_GENERATOR_SQL = (
    "(generator IS NOT NULL AND TRIM(generator) != '' "
    "AND LOWER(TRIM(generator)) NOT IN "
    f"({', '.join(repr(name) for name in UNATTRIBUTED_GENERATORS)}))"
)

# "No generator was recorded at all." Deliberately NARROWER than the negation of
# SD_ATTRIBUTED_GENERATOR_SQL, which also covers 'others': 'others' is a complete
# verdict ("metadata was found, no detector claimed it"), whereas 'unknown' — the
# value every parse starts at — survives only when nothing named a tool and no SD
# field turned up at all. NULL/blank are legacy rows that predate the column.
# TRIM because SD_ATTRIBUTED_GENERATOR_SQL trims: without it a generator of ' '
# satisfied neither predicate, so such a row was missing from the generator tabs
# and from the unnamed-generator count at the same time — reported by nothing.
# Same spelling the gallery's "has SD generation parameters" filter uses
# (db_query_filters._HAS_METADATA_CLAUSE), minus the table alias.
NO_GENERATOR_RECORDED_SQL = "(LOWER(TRIM(COALESCE(generator, ''))) IN ('', 'unknown'))"
# "This row records Stable Diffusion generation data." Any one of these is enough
# for metadata_parser/__init__.py to promote the generator off 'unknown' (the
# explicit-metadata branch and the closing fallback both do it), so the current
# parser cannot store one of these against no generator.
HAS_SD_METADATA_SQL = (
    "((prompt IS NOT NULL AND TRIM(prompt) != '') "
    "OR (negative_prompt IS NOT NULL AND TRIM(negative_prompt) != '') "
    "OR (checkpoint_normalized IS NOT NULL AND TRIM(checkpoint_normalized) != '') "
    "OR (loras IS NOT NULL AND TRIM(loras) NOT IN ('', '[]')))"
)
# The contradiction of those two: SD generation data stored against no generator.
# By the parser's own rule this row cannot have been written by today's code, so
# its attribution is stale — it is missing from the gallery's generator tabs and
# from every SD_ATTRIBUTED_GENERATOR_SQL query — and re-parsing it derives one.
# That makes it the actionable subset of "the generator is unknown", which as a
# whole-library figure is a composition fact rather than a defect.
UNATTRIBUTED_SD_METADATA_SQL = f"{NO_GENERATOR_RECORDED_SQL} AND {HAS_SD_METADATA_SQL}"


def normalize_prompt_token(token: str) -> str:
    """Normalize a prompt token for consistent matching.

    Rules:
    1. Convert to lowercase
    2. Replace underscores with spaces
    3. Strip whitespace

    Example: "Best_quality" = "best quality" = "BeStQualITY" -> "best quality"
    """
    return token.lower().replace('_', ' ').strip()


def normalize_prompt_match_mode(mode: Optional[str]) -> str:
    """Normalize prompt filter matching mode, preserving exact matching as the default."""
    normalized = str(mode or PROMPT_MATCH_MODE_EXACT).strip().lower()
    return normalized if normalized in VALID_PROMPT_MATCH_MODES else PROMPT_MATCH_MODE_EXACT


def escape_like_pattern(value: str) -> str:
    """Escape SQL LIKE wildcard characters to prevent pattern injection.

    Escapes %, _ and the escape character itself, so they are treated as literals
    in LIKE patterns with ESCAPE '\\'. Prompts are full of backslashes: "miku \\(vocaloid\\)".

    Example: "test_file" -> "test\\_file" (matches literal "test_file", not "testXfile")
    """
    return value.replace('\\', r'\\').replace('%', r'\%').replace('_', r'\_')


def normalize_lora_name(lora_name: str) -> str:
    """Normalize a LORA name for consistent matching.

    Strips path prefixes, weight notation, and file extensions:
    - "Anima\\anime\\my_lora.safetensors" -> "my_lora"
    - "my_lora:0.8" -> "my_lora"
    - "my_lora.safetensors" -> "my_lora"
    - Lowercase for matching
    """
    # Strip weight notation (everything after last colon if it's a number)
    if ':' in lora_name:
        parts = lora_name.rsplit(':', 1)
        try:
            float(parts[1])
            lora_name = parts[0]
        except ValueError:
            pass

    # Strip path prefix (keep only filename)
    lora_name = lora_name.replace('\\', '/').rsplit('/', 1)[-1]

    # Strip common model file extensions
    extensions_to_strip = ['.safetensors', '.ckpt', '.pt', '.pth', '.bin']
    lora_lower = lora_name.lower()
    for ext in extensions_to_strip:
        if lora_lower.endswith(ext):
            lora_name = lora_name[:-len(ext)]
            break

    return lora_name.lower().strip()


def normalize_checkpoint_name(checkpoint_name: Optional[str]) -> Optional[str]:
    """Normalize checkpoint names for cross-generator filter semantics."""
    return _normalize_checkpoint_name(checkpoint_name)


def character_prompt_search_text(metadata_json: Any) -> str:
    """Searchable NAI character-slot text from compact ``metadata_json``.

    Gallery ``prompt`` stays the base caption. After scan, search and prompt
    filters still need the slot strings that live on ``_parsed``.
    """
    metadata = metadata_json
    if isinstance(metadata, bytes):
        metadata = metadata.decode("utf-8", errors="replace")
    if isinstance(metadata, str):
        text = metadata.strip()
        if not text:
            return ""
        try:
            metadata = json.loads(text)
        except (TypeError, ValueError, json.JSONDecodeError):
            return ""
    if not isinstance(metadata, dict):
        return ""
    parsed = metadata.get("_parsed")
    if not isinstance(parsed, dict):
        return ""
    stored = parsed.get("character_prompt_text")
    if isinstance(stored, str) and stored.strip():
        return stored.strip()
    characters = parsed.get("character_prompts")
    if not isinstance(characters, list):
        return ""
    parts: List[str] = []
    for entry in characters:
        if not isinstance(entry, dict):
            continue
        for key in ("prompt", "negative_prompt"):
            value = str(entry.get(key) or "").strip()
            if value:
                parts.append(value)
    return ", ".join(parts)


def extract_prompt_tokens(prompt: str) -> set:
    """Extract normalized tokens from a prompt string.

    Used for exact token matching in filters.
    Splits by comma only, cleans parentheses/weights, normalizes.
    """
    return {token for _written, token in prompt_pieces(prompt)}


def prompt_pieces(prompt: Optional[str]) -> List[Tuple[str, str]]:
    """The pieces of a prompt between its commas, in order: (as written, as a token).

    Without weights and LoRA tags; a piece of a single character is no token.
    """
    if not prompt:
        return []

    # Remove XML-like tags and lora tags
    clean_prompt = re.sub(r'<[^<>]+>[^<]*</[^<>]+>', '', prompt)
    clean_prompt = re.sub(r'<lora:[^<>]+>', '', clean_prompt)
    clean_prompt = re.sub(r'<[^<>]+>', '', clean_prompt)

    pieces: List[Tuple[str, str]] = []
    for token in clean_prompt.split(','):
        token = token.strip()
        if not token:
            continue
        # Remove leading/trailing parentheses and weight suffixes
        clean_token = token.lstrip('(').rstrip(')')
        clean_token = re.sub(r':\d+(?:\.\d*)?\)?$', '', clean_token)
        clean_token = clean_token.strip()

        if clean_token and len(clean_token) > 1:
            normalized = normalize_prompt_token(clean_token)
            if normalized and len(normalized) > 1:
                pieces.append((clean_token, normalized))

    return pieces


def extract_lora_names(loras_json: str, prompt: str) -> set:
    """Extract normalized LORA names from loras JSON and prompt.

    Used for exact LORA matching in filters.
    """
    loras = set()

    # Extract from JSON array
    if loras_json:
        try:
            loras_list = json.loads(loras_json)
            for lora_name in loras_list:
                if lora_name and len(lora_name) > 2:
                    normalized = normalize_lora_name(lora_name)
                    if normalized and len(normalized) > 2:
                        loras.add(normalized)
        except (json.JSONDecodeError, TypeError) as e:
            logger.debug("Skipping unparseable loras_json in extract_lora_names: %s", e)

    # Extract from prompt (format: <lora:name:weight>)
    if prompt:
        lora_matches = re.findall(r'<lora:([^:<>]+)(?::[^<>]+)?>', prompt, re.IGNORECASE)
        for lora_name in lora_matches:
            if lora_name and len(lora_name) > 2:
                normalized = normalize_lora_name(lora_name)
                if normalized and len(normalized) > 2:
                    loras.add(normalized)

    return loras


def _serialize_loras(loras: Optional[List[str]]) -> Optional[str]:
    """Serialize LoRA names for storage while preserving empty lists."""
    return json.dumps(loras) if loras is not None else None


def _deserialize_loras(loras: Any) -> Optional[List[str]]:
    """Best-effort deserialize of stored LoRA JSON."""
    if loras is None:
        return None
    if isinstance(loras, list):
        return loras
    if isinstance(loras, str):
        try:
            value = json.loads(loras)
            return value if isinstance(value, list) else None
        except (json.JSONDecodeError, TypeError):
            return None
    return None


def _normalize_source_fingerprint(value: Any) -> Optional[int]:
    """Convert stored source fingerprint values to integers when possible."""
    if value is None:
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _normalize_content_fingerprint(value: Any) -> Optional[str]:
    """Normalize stored image content fingerprints."""
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def _row_value(row: Optional[Any], key: str) -> Any:
    """Read a field from either sqlite rows or plain dictionaries."""
    if row is None:
        return None
    if isinstance(row, dict):
        return row.get(key)
    try:
        return row[key]
    except (KeyError, IndexError, TypeError):
        return None


def _json_safe_db_value(value: Any) -> Any:
    """Convert SQLite row values into JSON-safe Python values."""
    if isinstance(value, bytes):
        return value.decode("utf-8", errors="replace")
    if isinstance(value, bytearray):
        return bytes(value).decode("utf-8", errors="replace")
    if isinstance(value, memoryview):
        return value.tobytes().decode("utf-8", errors="replace")
    if isinstance(value, dict):
        return {key: _json_safe_db_value(item) for key, item in value.items()}
    if isinstance(value, (list, tuple, set)):
        return [_json_safe_db_value(item) for item in value]
    return value


def _row_to_dict(row: Optional[Any]) -> Optional[Dict[str, Any]]:
    """Convert sqlite3.Row objects into JSON-safe dictionaries."""
    if row is None:
        return None
    return {
        key: _json_safe_db_value(value)
        for key, value in dict(row).items()
    }


def _rows_to_dicts(rows: List[Any]) -> List[Dict[str, Any]]:
    """Convert a sequence of sqlite3.Row objects into JSON-safe dictionaries."""
    return [_row_to_dict(row) for row in rows if row is not None]


def _has_source_fingerprint(row: Optional[Dict[str, Any]]) -> bool:
    """Return True when a row has both source fingerprint fields populated."""
    if not row:
        return False
    return (
        _normalize_source_fingerprint(_row_value(row, "source_mtime_ns")) is not None
        and _normalize_source_fingerprint(_row_value(row, "source_size")) is not None
    )


def _is_source_fingerprint_changed(existing_row: Optional[Dict[str, Any]], record: Dict[str, Any]) -> bool:
    """Check whether the stored source fingerprint differs from the incoming record."""
    if not existing_row or not _has_source_fingerprint(existing_row):
        return False

    incoming_mtime_ns = _normalize_source_fingerprint(record.get("source_mtime_ns"))
    incoming_size = _normalize_source_fingerprint(record.get("source_size"))
    if incoming_mtime_ns is None or incoming_size is None:
        return False

    return (
        _normalize_source_fingerprint(_row_value(existing_row, "source_mtime_ns")) != incoming_mtime_ns
        or _normalize_source_fingerprint(_row_value(existing_row, "source_size")) != incoming_size
    )


def _is_source_fingerprint_unverifiable(
    existing_row: Optional[Dict[str, Any]], record: Dict[str, Any]
) -> bool:
    """The stored mtime/size pair is (partly) missing, and this write brings both.

    Rows upgraded from before the pair was stored. ``_is_source_fingerprint_changed``
    calls them unchanged (nothing to compare), while the scanner's
    ``_source_fingerprint_matches`` calls them changed and re-parses the file; the
    write that follows is the first to record the pair.
    """
    if not existing_row or _has_source_fingerprint(existing_row):
        return False
    return (
        _normalize_source_fingerprint(record.get("source_mtime_ns")) is not None
        and _normalize_source_fingerprint(record.get("source_size")) is not None
    )


def _has_derived_state(row: Optional[Dict[str, Any]]) -> bool:
    """Return True when the row currently has derived data cached."""
    if not row:
        return False
    return any([
        _row_value(row, "tagged_at") is not None,
        _row_value(row, "ai_caption") is not None,
        _row_value(row, "aesthetic_score") is not None,
        bool(_row_value(row, "has_embedding")),
        bool(_row_value(row, "has_artist_predictions")),
        bool(_row_value(row, "has_style_vectors")),
    ])


def _should_clear_derived_state(
    existing_row: Optional[Dict[str, Any]],
    record: Dict[str, Any],
    *,
    source_changed: bool,
    mark_unreadable: bool,
) -> bool:
    """Decide whether the source change invalidates cached derived data.

    A write that could not read the file learned nothing about its pixels, so
    it never invalidates anything: the tags, captions, scores, embedding and
    digest stay until a scan that can read the file compares digests.
    """
    if mark_unreadable:
        return False
    if not _has_derived_state(existing_row):
        return False

    metadata_status = str(record.get("metadata_status") or "complete").strip().lower()
    if metadata_status == "pending":
        # Placeholder scan rows do not know yet whether pixel data changed.
        return False

    previous_fingerprint = _normalize_content_fingerprint(_row_value(existing_row, "content_fingerprint"))
    incoming_fingerprint = _normalize_content_fingerprint(record.get("content_fingerprint"))
    if previous_fingerprint is not None and incoming_fingerprint is not None:
        return previous_fingerprint != incoming_fingerprint

    if not source_changed:
        return False

    if previous_fingerprint is None or incoming_fingerprint is None:
        return True

    return False


def _should_withhold_source_fingerprint(
    existing_row: Optional[Dict[str, Any]],
    record: Dict[str, Any],
) -> bool:
    """Record no mtime/size this time: the row stays incomparable on purpose.

    The unverifiable case of ``_should_forget_content_fingerprint`` for a row
    that HAS derived state and a fingerprint, when this write brings no new
    digest. Forgetting the fingerprint there would let the next hash claim the
    empty slot and wash stale tags into "matches the new pixels"; recording
    the pair would make the row a permanent unchanged hit with the old digest.
    Withholding the pair does neither: the next scan re-parses and hashes the
    file again (``_source_fingerprint_matches`` is False without a pair,
    ``_should_compute_content_fingerprint`` is True with a fingerprint), and
    the digest comparison in ``_should_clear_derived_state`` decides -- pipeline
    tags go only if the pixels changed, manual tags stay either way.
    """
    if not _has_derived_state(existing_row):
        return False
    if not _is_source_fingerprint_unverifiable(existing_row, record):
        return False
    if _normalize_content_fingerprint(record.get("content_fingerprint")) is not None:
        return False
    return _normalize_content_fingerprint(_row_value(existing_row, "content_fingerprint")) is not None


def _should_hold_source_pair_while_unreadable(
    existing_row: Optional[Dict[str, Any]],
    *,
    mark_unreadable: bool,
) -> bool:
    """An unreadable write keeps the last readable mtime/size.

    The row keeps its digest and what was derived from it (see
    ``_should_clear_derived_state``). Storing the unreadable file's mtime/size
    next to that digest would let the next scan call the file unchanged and
    trust a digest of pixels it never compared; keeping the old pair makes the
    next scan read the file again, and its digest decides what stays.
    """
    if not mark_unreadable:
        return False
    if _has_derived_state(existing_row):
        return True
    return _normalize_content_fingerprint(_row_value(existing_row, "content_fingerprint")) is not None


def _should_forget_content_fingerprint(
    existing_row: Optional[Dict[str, Any]],
    record: Dict[str, Any],
    *,
    source_changed: bool,
) -> bool:
    """The file changed but this write brings no new fingerprint: drop the old one.

    ``_should_clear_derived_state`` answers False for a row with nothing derived,
    so the scan upsert and the metadata rewrite used to keep the stored
    fingerprint through ``COALESCE(?, content_fingerprint)`` while storing the
    new mtime and size. The scanner and the style index treat a matching
    mtime/size pair as "same pixels, keep the fingerprint"
    (``image_manager_gates._source_fingerprint_matches``,
    ``style_vector_prepare.fingerprint_for``), so that row described the new
    pixels with a digest of the old ones for good. A NULL is never matched; every
    pipeline that needs the fingerprint hashes the file again.

    A ``pending`` placeholder does not consume the new mtime/size either, so it
    keeps the fingerprint too: the backfill for the same scan decides.

    A row with no stored mtime/size pair cannot be compared at all; when this
    write records the pair for the first time without a new digest, the old
    fingerprint is as unverifiable as a changed one and goes the same way.
    Rows with derived state are left alone on that path: deleting machine
    output on a guess is a product choice ``_should_clear_derived_state``
    already makes, and the fingerprint that describes it stays with it.
    """
    if not source_changed:
        if _has_derived_state(existing_row):
            return False
        if not _is_source_fingerprint_unverifiable(existing_row, record):
            return False

    metadata_status = str(record.get("metadata_status") or "complete").strip().lower()
    if metadata_status == "pending":
        return False

    if _normalize_content_fingerprint(record.get("content_fingerprint")) is not None:
        return False

    return _normalize_content_fingerprint(_row_value(existing_row, "content_fingerprint")) is not None
