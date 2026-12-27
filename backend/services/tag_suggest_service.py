"""Unified tag suggestion service (v3.5.0).

Backs ``GET /api/tags/suggest`` — the shared type-ahead source for every
tag-typing surface (Dataset Maker caption editor, image-detail tag editor,
mass tag editor, caption-editor export preview).

Merges up to three sources per query:

1. **Library tags** — the user's own ``tags`` table, frequency-ranked.
   Always available; the only source when no vocabulary file is present.
2. **Bundled danbooru vocabulary** — ``backend/assets/danbooru_tags.csv``
   (MIT-licensed export from DominikDoom/a1111-sd-webui-tagcomplete):
   ~140k tags sorted by post count, with danbooru category codes and
   alias lists. Aliases participate in matching (typing "boobs" suggests
   "breasts").
3. **Chinese / Japanese names** — the everyday words for the most used
   tags (``services/everyday_names.py``), then the bundled MIT table derived
   from StoryAura/Danbooru-Dataset-csv (``backend/assets/danbooru_zh.csv``).
   A user drop-in at ``<DATA_DIR>/danbooru_zh.csv`` replaces that table and
   wins over the everyday words, so upgrades never overwrite a personal
   translation file. Accepted shape: CSV where column 1 is the tag and
   column 2 a comma-joined list of CJK names (header auto-detected). CJK
   queries match any part of those names, whole names first, and
   suggestions carry a ``zh`` display string.

The vocabulary loads lazily on first use (~0.5 s for 140k rows) and is
cached for the process lifetime. Matching is a linear scan over the
count-sorted rows with early exit, so buckets come out popularity-ranked
for free. Popular character tags missing from the 140k dump are merged
from the StoryAura character catalog so CJK hits like 初音未来 resolve.
"""

import csv
import logging
import re
import sqlite3
import threading
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from services import everyday_names

logger = logging.getLogger(__name__)

# Rows: (tag, count, category_code, match_blob) — match_blob is the
# lowercase tag plus aliases joined by commas, scanned with substring
# matching. Queries never contain commas (commas end the token in every
# attached input), so matches cannot straddle alias boundaries.
_VocabRow = Tuple[str, int, int, str]

_LOCK = threading.Lock()
_VOCAB: Optional[List[_VocabRow]] = None
_ZH_DISPLAY: Optional[Dict[str, str]] = None  # tag -> the name to show
# Behind the names the big table was translated with, always full width.
_IN_A_BRACKET = re.compile("\uff08([^\uff08\uff09]+)\uff09$")
_ZH_BLOBS: Optional[List[Tuple[str, str, int, int]]] = None  # zh_lower, tag, count, code
_ZH_IS_OWN = False  # the names come from the user's own file
_ZH_FOLDED: Tuple[Optional[list], List[str]] = (None, [])  # see folded_names()
_VOCAB_INDEX: Optional[Dict[str, int]] = None  # tag -> vocab list index
_ZH_NAMES: Optional[Dict[str, str]] = None  # tag -> name in simplified Chinese

_CJK_RE = re.compile(r"[぀-ヿ㐀-䶿一-鿿豈-﫿]")
_KANA_RE = re.compile(r"[ぁ-ゖァ-ヺ]")
_HAN_RE = re.compile(r"[㐀-䶿一-鿿]")

# Mirrors the mapping categorize_tag() applies to booru category names.
_BOORU_CODE_TO_APP_CATEGORY = {
    1: "artist",
    3: "character",  # copyright — closest app bucket, same as categorize_tag
    4: "character",
    5: "meta",
    9: "rating",
}

MAX_LIMIT = 50
DEFAULT_LIMIT = 20


def _bundled_assets() -> Path:
    return Path(__file__).resolve().parent.parent / "assets"


def _danbooru_csv_path() -> Path:
    return _bundled_assets() / "danbooru_tags.csv"


def _zh_csv_paths() -> List[Path]:
    paths: List[Path] = []
    try:
        import config

        paths.append(Path(config.DATA_DIR) / "danbooru_zh.csv")
    except Exception:  # pragma: no cover - config always importable in app
        pass
    paths.append(_bundled_assets() / "danbooru_zh.csv")
    return paths


def reset_cache() -> None:
    """Testing hook: drop the loaded vocabulary so paths can be re-resolved."""
    global _VOCAB, _ZH_DISPLAY, _ZH_BLOBS, _ZH_IS_OWN, _VOCAB_INDEX, _ZH_NAMES
    with _LOCK:
        _VOCAB = None
        _ZH_NAMES = None
        _ZH_DISPLAY = None
        _ZH_BLOBS = None
        _ZH_IS_OWN = False
        _VOCAB_INDEX = None


def _normalize_tag(raw: str) -> str:
    return raw.strip().lower().replace(" ", "_")


def _load_danbooru_vocab() -> List[_VocabRow]:
    path = _danbooru_csv_path()
    rows: List[_VocabRow] = []
    if not path.is_file():
        logger.info("Danbooru vocabulary not found at %s; suggest falls back to library tags only", path)
        return rows
    try:
        with path.open("r", encoding="utf-8", newline="") as f:
            for parts in csv.reader(f):
                if len(parts) < 3:
                    continue
                tag = _normalize_tag(parts[0])
                if not tag:
                    continue
                try:
                    code = int(parts[1])
                except (TypeError, ValueError):
                    code = 0
                try:
                    count = int(parts[2])
                except (TypeError, ValueError):
                    count = 0
                aliases = parts[3].strip().lower() if len(parts) > 3 else ""
                blob = tag if not aliases else f"{tag},{aliases}"
                rows.append((tag, count, code, blob))
    except Exception as exc:
        logger.warning("Failed to load danbooru vocabulary from %s: %s", path, exc)
        return []
    logger.info("Loaded %d danbooru vocabulary tags from %s", len(rows), path)
    return rows


def _zh_count_and_code(tag: str, vocab: List[_VocabRow], vocab_index: Dict[str, int]) -> Tuple[int, int]:
    idx = vocab_index.get(tag)
    if idx is not None:
        _name, count, code, _blob = vocab[idx]
        return int(count), int(code)
    try:
        from danbooru_catalog import get_character, is_series

        character = get_character(tag)
        if character:
            return int(character.get("post_count") or 0), 4
        if is_series(tag):
            return 0, 3
    except Exception as exc:
        logger.debug("character catalog unavailable for %s: %s", tag, exc)
    return 0, 0


def _read_zh_names(path: Path) -> Dict[str, List[str]]:
    """``{tag: its Chinese and Japanese names}`` of one table file."""
    names: Dict[str, List[str]] = {}
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.reader(f)
        header = next(reader, None)
        # Header-less two-column files are fine too: treat a first
        # row whose second cell contains CJK as data, not header.
        if header and len(header) >= 2 and _CJK_RE.search(header[1] or ""):
            f.seek(0)
            reader = csv.reader(f)
        for parts in reader:
            if len(parts) < 2:
                continue
            tag = _normalize_tag(parts[0])
            listed = [name.strip() for name in (parts[1] or "").split(",") if name.strip()]
            if tag and listed:
                names[tag] = _without_the_bracket(listed) if "_(" in tag else listed
    return names


def _is_half_translated(tag: str, name: str) -> bool:
    """steaming杯子, trefoil（译名）: the table left a word of the tag as it was."""
    if "译名" in name:
        return True
    left = (word for word in re.findall(r"[a-z]{4,}", tag) if word in name)
    return bool(_HAN_RE.search(name)) and any(left)


def _without_the_bracket(names: List[str]) -> List[str]:
    """asuna（蔚蓝档案）,蔚蓝档案: the table also lists what stands in the bracket, which is
    the name of the series and none of hers."""
    inside = {found.group(1) for name in names if (found := _IN_A_BRACKET.search(name))}
    return [name for name in names if name not in inside] or names


def _load_zh_translations(
    vocab: List[_VocabRow], vocab_index: Dict[str, int]
) -> Tuple[Dict[str, str], List[Tuple[str, str, int, int]], bool]:
    """The names to show, every name to search, and whether the user's own file gave them."""
    table: Dict[str, List[str]] = {}
    is_own = False
    for path in _zh_csv_paths():
        if not path.is_file():
            continue
        try:
            table = _read_zh_names(path)
        except Exception as exc:
            logger.warning("Failed to load zh tag translations from %s: %s", path, exc)
            continue
        is_own = path.parent != _bundled_assets()
        logger.info("Loaded %d zh tag translations from %s", len(table), path)
        break

    display: Dict[str, str] = {}
    blobs: List[Tuple[str, str, int, int]] = []
    everyday = everyday_names.rows()
    for tag in dict.fromkeys([*table, *everyday]):
        listed = table.get(tag, [])
        spoken = everyday[tag].cjk if tag in everyday else ()
        if is_own and listed:
            names = [*listed, *spoken]
            display[tag] = names[0]
        else:
            names = [*spoken, *listed]
            # A Japanese name only when the table has no Chinese one. A name that is half
            # English is still found by typing it, and the tag itself is shown instead.
            shown = next((n for n in names if not _KANA_RE.search(n)), names[0])
            if spoken or not _is_half_translated(tag, shown):
                display[tag] = shown
        count, code = _zh_count_and_code(tag, vocab, vocab_index)
        blobs.append((",".join(dict.fromkeys(names)).lower(), tag, count, code))
    blobs.sort(key=lambda item: item[2], reverse=True)
    return display, blobs, is_own


def folded_names() -> List[str]:
    """The names of ``_ZH_BLOBS``, row by row, in the spelling words are compared in."""
    global _ZH_FOLDED
    blobs = _ZH_BLOBS or []
    if _ZH_FOLDED[0] is not blobs:
        _ZH_FOLDED = (blobs, [everyday_names.fold(row[0]) for row in blobs])
    return _ZH_FOLDED[1]


def _ensure_loaded() -> None:
    global _VOCAB, _ZH_DISPLAY, _ZH_BLOBS, _ZH_IS_OWN, _VOCAB_INDEX
    if _VOCAB is not None:
        return
    with _LOCK:
        if _VOCAB is not None:
            return
        vocab = _load_danbooru_vocab()
        index = {row[0]: i for i, row in enumerate(vocab)}
        extras = []
        if vocab:
            try:
                from danbooru_catalog import extra_vocab_rows

                extras = extra_vocab_rows(set(index))
            except Exception as exc:
                logger.debug("character catalog extras unavailable: %s", exc)
                extras = []
        if extras:
            vocab = list(vocab)
            vocab.extend(extras)
            vocab.sort(key=lambda row: row[1], reverse=True)
            index = {row[0]: i for i, row in enumerate(vocab)}
            logger.info("Merged %d extra StoryAura character tags into vocabulary", len(extras))
        display, blobs, is_own = _load_zh_translations(vocab, index)
        # Publish fully-built structures last so readers never see partials.
        _VOCAB_INDEX = index
        _ZH_DISPLAY = display
        _ZH_BLOBS = blobs
        _ZH_IS_OWN = is_own
        _VOCAB = vocab


def get_vocab_tag_index() -> Optional[Dict[str, int]]:
    """Expose the loaded tag→index map for membership tests.

    Used by prompt_text_scorer to judge whether an arbitrary string from a
    ComfyUI graph "reads like a prompt" (v3.5.0 metadata L2 fallback).
    Returns None when the bundled vocabulary is unavailable — callers must
    fail open to structure-only heuristics.
    """
    try:
        _ensure_loaded()
    except Exception as exc:  # pragma: no cover - defensive: parser must not die
        logger.warning("danbooru vocab unavailable for prompt scoring: %s", exc)
        return None
    return _VOCAB_INDEX


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _query_library_tags(q_norm: str, limit: int) -> List[Tuple[str, int]]:
    """Frequency-ranked tags from the user's library matching the query."""
    import database

    sql = (
        "SELECT tag, COUNT(*) AS cnt FROM tags "
        "GROUP BY tag "
        "ORDER BY cnt DESC, tag ASC"
    )
    params: Tuple[Any, ...] = ()
    if q_norm:
        sql = (
            "SELECT tag, COUNT(*) AS cnt FROM tags "
            "WHERE REPLACE(LOWER(tag), ' ', '_') LIKE ? ESCAPE '\\' "
            "GROUP BY tag "
            "ORDER BY cnt DESC, tag ASC"
        )
        params = (f"%{_escape_like(q_norm)}%",)
    try:
        conn = database.get_connection()
        try:
            cur = conn.execute(sql + " LIMIT ?", params + (limit,))
            return [(str(row[0]), int(row[1])) for row in cur.fetchall()]
        finally:
            conn.close()
    except sqlite3.Error as exc:
        logger.warning("Library tag lookup failed for suggest: %s", exc)
        return []


def _category_for(tag: str, code: int = 0) -> str:
    mapped = _BOORU_CODE_TO_APP_CATEGORY.get(code)
    if mapped:
        return mapped
    try:
        from tag_rules import categorize_tag

        return categorize_tag(tag)
    except Exception:  # pragma: no cover - defensive
        return "unknown"


def _copyright_for(tag: str) -> Optional[str]:
    try:
        from danbooru_catalog import get_character

        character = get_character(tag)
    except Exception:
        character = None
    if not character:
        return None
    copyright_ = str(character.get("copyright") or "").strip()
    return copyright_ or None


def _entry(tag: str, count: int, source: str, code: int = 0) -> Dict[str, Any]:
    zh = (_ZH_DISPLAY or {}).get(tag)
    return {
        "tag": tag,
        "count": count,
        "source": source,
        "category": _category_for(tag, code),
        "zh": zh,
        "copyright": _copyright_for(tag),
    }


def _scan_danbooru(q_norm: str, limit: int, seen: set) -> List[Dict[str, Any]]:
    """Popularity-ranked exact/prefix/contains buckets from the vocabulary."""
    vocab = _VOCAB or []
    exact: List[Dict[str, Any]] = []
    exact_idx = (_VOCAB_INDEX or {}).get(q_norm)
    if exact_idx is not None and q_norm not in seen:
        tag, count, code, _ = vocab[exact_idx]
        exact.append(_entry(tag, count, "danbooru", code))
    prefix: List[Dict[str, Any]] = []
    contains: List[Dict[str, Any]] = []
    for tag, count, code, blob in vocab:
        if tag in seen or tag == q_norm:
            continue
        if blob.startswith(q_norm) or f",{q_norm}" in blob:
            # startswith on the blob == prefix of the canonical tag; an
            # alias hit right after a comma also reads as a strong match.
            if len(prefix) < limit:
                prefix.append(_entry(tag, count, "danbooru", code))
        elif q_norm in blob:
            if len(contains) < limit:
                contains.append(_entry(tag, count, "danbooru", code))
        if len(prefix) >= limit and len(contains) >= limit:
            break
    return exact + prefix + contains


def _named(typed: str) -> List[Tuple[str, int, int, bool]]:
    """``(tag, count, code, is it called exactly that)`` for every tag with ``typed`` in a name."""
    wanted = everyday_names.fold(typed)
    return [
        (tag, count, code, wanted in names.split(","))
        for (_names, tag, count, code), names in zip(_ZH_BLOBS or [], folded_names())
        if wanted in names
    ]


def library_tags_named(typed: str) -> List[Dict[str, Any]]:
    """The library's tags with the Chinese or Japanese ``typed`` in their name.

    ``{"tag", "count", "exact"}``, those called exactly that first, then the
    ones with more pictures. Nothing for a word in Latin letters.
    """
    typed = typed.strip()
    if not _CJK_RE.search(typed):
        return []
    import database

    _ensure_loaded()
    try:
        rows = database.get_all_tags()
    except sqlite3.Error as exc:
        logger.warning("Library tags could not be read for a name search: %s", exc)
        return []
    exact: Dict[str, bool] = {}
    for tag, _count, _code, is_exact in _named(typed):
        exact[tag] = is_exact or exact.get(tag, False)
    found = [
        {"tag": row["tag"], "count": row["count"], "exact": exact[_normalize_tag(row["tag"])]}
        for row in rows
        if _normalize_tag(row["tag"]) in exact
    ]
    return sorted(found, key=lambda row: (not row["exact"], -row["count"], row["tag"]))


def _scan_zh(typed: str, limit: int, seen: set) -> List[Dict[str, Any]]:
    """Tags with a name containing ``typed``, those called exactly that first."""
    exact: List[Dict[str, Any]] = []
    contains: List[Dict[str, Any]] = []
    for tag, count, code, is_exact in _named(typed):
        if tag in seen:
            continue
        if is_exact:
            exact.append(_entry(tag, count, "danbooru", code))
        elif len(contains) < limit:
            contains.append(_entry(tag, count, "danbooru", code))
    found = (exact + contains)[:limit]
    seen.update(item["tag"] for item in found)
    return found


def _chinese_name(every: str) -> str:
    """The first name in simplified Chinese; the bundled list mixes in Japanese and traditional ones."""
    for name in (part.strip() for part in every.split(",")):
        if not _CJK_RE.search(name) or _KANA_RE.search(name):
            continue
        try:
            name.encode("gb2312")
        except UnicodeEncodeError:
            continue
        return name
    return ""


def zh_names(tags: List[str]) -> Dict[str, str]:
    """The Chinese name of each tag the bundled list knows, under the spelling it was asked with."""
    global _ZH_NAMES
    _ensure_loaded()
    if _ZH_NAMES is None:
        shown = _ZH_DISPLAY or {}
        found = (
            (tag, _chinese_name(every))
            for every, tag, _count, _code in _ZH_BLOBS or []
            if tag in shown
        )
        _ZH_NAMES = {tag: name for tag, name in found if name}
    named = {tag: _ZH_NAMES.get(_normalize_tag(tag)) for tag in tags}
    return {tag: name for tag, name in named.items() if name}


def get_tag_info(tag: str) -> Dict[str, Any]:
    """Everything the app knows about ONE tag — the learn-while-tagging
    popover (competitive roadmap #6; Persona C): canonical category,
    danbooru popularity + aliases + zh display from the bundled vocab
    (alias hits, including CJK, resolve to their canonical tag),
    character copyright/parent from the StoryAura catalog, implication
    edges both ways from the bundled/drop-in table, and the live library
    count. Read-only; unknown tags still return the category heuristic +
    library count so hand-rolled tags are not a dead end."""
    _ensure_loaded()
    q_norm = _normalize_tag(tag)
    info: Dict[str, Any] = {
        "tag": q_norm,
        "canonical": q_norm,
        "found_in_vocab": False,
        "category": None,
        "danbooru_count": 0,
        "aliases": [],
        "zh": None,
        "copyright": None,
        "parent_tag": None,
        "implies": [],
        "implied_by": [],
        "library_count": 0,
    }
    if not q_norm:
        return info

    vocab = _VOCAB or []
    index = _VOCAB_INDEX or {}
    idx = index.get(q_norm)
    if idx is None:
        # Alias hit: comma-boundary scan over the blobs (tiny cost, one-off).
        needle = f",{q_norm}"
        for row_idx, (_tag, _count, _code, blob) in enumerate(vocab):
            if blob.endswith(needle) or f"{needle}," in blob:
                idx = row_idx
                break
    canonical = q_norm
    code = 0
    if idx is None:
        wanted = everyday_names.fold(q_norm)
        named = [
            row[1]
            for row, names in zip(_ZH_BLOBS or [], folded_names())
            if wanted in names and wanted in names.split(",")
        ]
        if named:
            # The tag shown under this word, before one that only also uses it.
            canonical = next(
                (t for t in named if everyday_names.fold((_ZH_DISPLAY or {}).get(t, "")) == wanted),
                named[0],
            )
            idx = index.get(canonical)
    if idx is not None:
        canonical, count, code, blob = vocab[idx]
        info["canonical"] = canonical
        info["found_in_vocab"] = True
        info["danbooru_count"] = int(count)
        parts = blob.split(",")
        info["aliases"] = [alias for alias in parts[1:] if alias]
        info["zh"] = (_ZH_DISPLAY or {}).get(canonical)
    elif canonical != q_norm:
        info["canonical"] = canonical
        info["found_in_vocab"] = True
        info["zh"] = (_ZH_DISPLAY or {}).get(canonical)
        count, code = _zh_count_and_code(canonical, vocab, index)
        info["danbooru_count"] = int(count)
    info["category"] = _category_for(canonical, code)

    try:
        from danbooru_catalog import get_character

        character = get_character(canonical)
    except Exception:
        character = None
    if character:
        copyright_ = str(character.get("copyright") or "").strip()
        parent = str(character.get("parent_tag") or "").strip()
        info["copyright"] = copyright_ or None
        info["parent_tag"] = parent or None
        if not info["found_in_vocab"]:
            info["found_in_vocab"] = True
            info["canonical"] = canonical
            info["danbooru_count"] = int(character.get("post_count") or 0)
            info["category"] = "character"
            info["zh"] = info["zh"] or (_ZH_DISPLAY or {}).get(canonical)

    zh_display = info["zh"] or (_ZH_DISPLAY or {}).get(canonical)
    info["zh"] = zh_display
    if zh_display and zh_display not in info["aliases"]:
        info["aliases"] = list(info["aliases"]) + [zh_display]

    try:
        from services.tag_training_filters import _implication_table

        table = _implication_table()
        # _implication_key folds underscores to spaces — match that form.
        key = canonical.replace("_", " ")
        # Table values are space-folded; the API speaks underscore form
        # like every other tag surface in the app.
        info["implies"] = sorted(p.replace(" ", "_") for p in table.get(key, set()))
        info["implied_by"] = sorted(
            child.replace(" ", "_")
            for child, parents in table.items()
            if key in parents
        )
    except Exception:  # pragma: no cover - popover data is best-effort
        logger.debug("implication lookup failed for %s", canonical, exc_info=True)

    try:
        import database as db

        counts = {row["tag"].lower().replace("_", " "): row["count"] for row in db.get_all_tags()}
        info["library_count"] = int(
            counts.get(canonical) or counts.get(q_norm) or 0
        )
    except Exception:  # pragma: no cover
        logger.debug("library count lookup failed for %s", canonical, exc_info=True)
    return info


def suggest(q: str = "", limit: int = DEFAULT_LIMIT) -> Dict[str, Any]:
    """Return merged, ranked tag suggestions for a partial token."""
    limit = max(1, min(int(limit or DEFAULT_LIMIT), MAX_LIMIT))
    _ensure_loaded()

    raw = (q or "").strip()
    q_norm = _normalize_tag(raw)

    library = _query_library_tags(q_norm, limit)
    lib_exact: List[Dict[str, Any]] = []
    lib_prefix: List[Dict[str, Any]] = []
    lib_contains: List[Dict[str, Any]] = []
    seen: set = set()
    for tag, count in library:
        tag_norm = _normalize_tag(tag)
        seen.add(tag_norm)
        item = _entry(tag_norm, count, "library")
        if not q_norm or tag_norm == q_norm:
            (lib_exact if q_norm else lib_prefix).append(item)
        elif tag_norm.startswith(q_norm):
            lib_prefix.append(item)
        else:
            lib_contains.append(item)
    for row in library_tags_named(raw)[:limit]:
        tag_norm = _normalize_tag(row["tag"])
        if tag_norm not in seen:
            seen.add(tag_norm)
            item = _entry(tag_norm, row["count"], "library")
            (lib_exact if row["exact"] else lib_contains).append(item)

    dan: List[Dict[str, Any]] = []
    if q_norm:
        if _CJK_RE.search(raw):
            dan = _scan_zh(raw, limit, seen)
        else:
            dan = _scan_danbooru(q_norm, limit, seen)

    dan_exact = [d for d in dan if d["tag"] == q_norm]
    dan_rest = [d for d in dan if d["tag"] != q_norm]
    merged = lib_exact + dan_exact + lib_prefix + lib_contains + dan_rest

    return {
        "suggestions": merged[:limit],
        "danbooru_loaded": bool(_VOCAB),
        "zh_loaded": bool(_ZH_BLOBS),
    }
