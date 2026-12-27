"""Model/tag-table path-resolution mixin for WD14Tagger (split 2026-07).

Methods moved VERBATIM from tagger.py: _validate_model_file / _get_model_paths / _load_tags. Zero manifested
lines. MODELS is origin-imported from config (the same dict object the
facade re-exports; no suite patches ``tagger.MODELS``), and
self._download_model resolves through the class MRO to the download mixin.
The logger keeps the original "tagger" channel.
"""

import csv
import itertools
import json
import logging
import os
from typing import Iterator, List, Tuple

from config import TAGGER_MODELS as MODELS
from text_counts import count_text

logger = logging.getLogger("tagger")

# PixAI v1.0 tags.json category -> the category rows are stored under.
# Style tags are artist names; meta tags (highres, ...) keep their own name.
_PIXAI_V1_GENERAL_OVERRIDES = {"style": "artist", "meta": "meta"}
_PIXAI_V1_RATINGS = {
    "rating:g": "general",
    "rating:s": "sensitive",
    "rating:q": "questionable",
    "rating:e": "explicit",
}
# The same table as selected_tags.csv says the categories as danbooru numbers.
_PIXAI_V1_CSV_CATEGORIES = {
    "0": "general",
    "1": "style",
    "3": "copyright",
    "4": "character",
    "5": "meta",
    "9": "rating",
}
# DanbooruTagQuery (realphongha/danbooru-tag-query, issue #20) ships its
# vocabulary as two files: tag_to_id.json (tag -> output index) and, beside it,
# tag_category.json (tag -> danbooru category code). Codes follow
# selected_tags.csv: 0 general, 1 artist, 3 copyright, 4 character, 5 meta.
DTQ_CATEGORY_FILE = "tag_category.json"
_DTQ_GENERAL_OVERRIDES = {1: "artist", 5: "meta"}
_JSON_METADATA_FORMATS = {"camie_v2", "pixai_v1", "dtq_json", "haruka_json"}


def _pixai_v1_csv_groups(tags_path: str) -> Iterator[Tuple[str, int, List[str]]]:
    """(category, model index of its first tag, its tags) of PixAI v1.0's ``selected_tags.csv``.

    One row per model index. A missing or moved row would shift every tag after
    it, so a file whose numbers do not count up, or that ends before the
    ratings, is rejected.
    """
    with open(tags_path, "r", encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    if any(row["tag_id"] != str(index) for index, row in enumerate(rows)):
        raise ValueError(f"PixAI tag file {tags_path} does not list its tags one after the other.")
    if not rows or rows[-1]["category"] != "9":
        raise ValueError(f"PixAI tag file {tags_path} is cut off: its last tags must be the ratings.")
    for code, group in itertools.groupby(enumerate(rows), key=lambda item: item[1]["category"]):
        members = list(group)
        yield _PIXAI_V1_CSV_CATEGORIES[code], members[0][0], [row["name"] for _index, row in members]


class _TagTableMixin:
    """Custom-path hard contract, ONNX file validation, WD14/camie tag tables."""

    def _validate_model_file(self, model_path: str) -> bool:
        """
        Validate that an ONNX model file is not corrupted.
        Returns True if valid, False if corrupted or invalid.
        """
        if not os.path.exists(model_path):
            return False

        # Check file size - ONNX models should be at least 1MB
        try:
            file_size = os.path.getsize(model_path)
            if file_size < 1024 * 1024:  # Less than 1MB is suspicious
                logger.warning(
                    f"Model file {model_path} is suspiciously small ({file_size} bytes)"
                )
                return False
        except OSError:
            return False

        # Try to read the file header to verify it's a valid ONNX file
        try:
            with open(model_path, "rb") as f:
                header = f.read(4)
                # ONNX files start with specific protobuf bytes
                if len(header) < 4:
                    return False
        except Exception as e:
            logger.error(f"Error reading model file header: {e}")
            return False

        return True

    def _get_model_paths(self) -> Tuple[str, str]:
        """Get model and tags file paths."""
        # If direct paths are provided, use them. Explicit local paths are hard contracts:
        # a typo must fail loudly, not fall back to downloading or auto-discovery.
        if self.model_path:
            if not os.path.exists(self.model_path):
                raise FileNotFoundError(
                    f"Custom ONNX model file not found: {self.model_path}"
                )

            model_config = MODELS.get(self.model_name, {})
            metadata_format = str(
                model_config.get("metadata_format", "wd14_csv")
            ).lower()
            allowed_tag_exts = (
                {".json"} if metadata_format in _JSON_METADATA_FORMATS else {".csv"}
            )
            if self.tags_path:
                if not os.path.exists(self.tags_path):
                    raise FileNotFoundError(
                        f"Custom tags/metadata file not found: {self.tags_path}"
                    )
                tags_ext = os.path.splitext(self.tags_path)[1].lower()
                if tags_ext not in allowed_tag_exts:
                    allowed_text = " or ".join(sorted(allowed_tag_exts))
                    raise ValueError(
                        f"Tags/metadata file for {self.model_name} must be {allowed_text}."
                    )
                return self.model_path, self.tags_path
            # Try to find the profile-specific tags/metadata file next to the model.
            model_dir = os.path.dirname(self.model_path)
            configured_tags_file = str(model_config.get("tags_file") or "").strip()
            candidate_names = []
            if configured_tags_file:
                candidate_names.append(configured_tags_file)
            if metadata_format == "camie_v2":
                candidate_names.extend(
                    ["camie-tagger-v2-metadata.json", "metadata.json"]
                )
            elif metadata_format == "dtq_json":
                candidate_names.append("tag_to_id.json")
            else:
                candidate_names.append("selected_tags.csv")

            possible_tags = []
            seen_tags = set()
            for candidate_name in candidate_names:
                if not candidate_name:
                    continue
                if os.path.splitext(candidate_name)[1].lower() not in allowed_tag_exts:
                    continue
                for candidate_path in [
                    os.path.join(model_dir, candidate_name),
                    os.path.join(model_dir, "..", candidate_name),
                ]:
                    normalized_candidate = os.path.normpath(candidate_path)
                    if normalized_candidate in seen_tags:
                        continue
                    seen_tags.add(normalized_candidate)
                    possible_tags.append(normalized_candidate)
            for tags_path in possible_tags:
                if os.path.exists(tags_path):
                    return self.model_path, tags_path
            expected = " or ".join(candidate_names) or "a supported tags/metadata file"
            raise ValueError(
                f"Tags/metadata file not found for {self.model_name}. Expected {expected}. "
                "Please provide tags_path for custom model."
            )

        # Otherwise, download from HuggingFace
        return self._download_model()

    def _load_tags(self, tags_path: str):
        """Load tag metadata for classic WD CSV files, PixAI CSV exports, or Camie JSON metadata."""
        self.tags = []
        self.general_tags = []
        self.copyright_tags = []
        self.character_tags = []
        self.rating_tags = []
        self.rating_indices = {}
        # tag name -> true category for tags that live in the general bucket
        # but aren't 'general' (camie's artist/meta/year entries).
        self._general_category_overrides = {}

        if self._metadata_format == "pixai_v1":
            self._load_pixai_v1_tags(tags_path)
            return

        if self._metadata_format == "pixai_v1_csv":
            for group in _pixai_v1_csv_groups(tags_path):
                self._add_pixai_v1_group(*group)
            return

        if self._metadata_format == "dtq_json":
            self._load_dtq_tags(tags_path)
            return

        if self._metadata_format == "haruka_json":
            self._load_haruka_tags(tags_path)
            return

        if self._metadata_format == "camie_v2" or tags_path.lower().endswith(".json"):
            with open(tags_path, "r", encoding="utf-8") as f:
                metadata = json.load(f)
            dataset_info = metadata.get("dataset_info", {})
            tag_mapping = dataset_info.get("tag_mapping", {})
            idx_to_tag = tag_mapping.get("idx_to_tag", {})
            tag_to_category = tag_mapping.get("tag_to_category", {})

            def normalize_rating_name(name: str) -> str:
                lowered = str(name or "").strip().lower()
                if lowered.startswith("rating_"):
                    lowered = lowered.split("rating_", 1)[1]
                return lowered

            for index_key, tag_name in idx_to_tag.items():
                try:
                    tag_idx = int(index_key)
                except (TypeError, ValueError):
                    continue
                category = str(tag_to_category.get(tag_name, "general")).strip().lower()
                self.tags.append(tag_name)
                if category == "copyright":
                    self.copyright_tags.append((tag_idx, tag_name))
                elif category in {"general", "meta", "year", "artist"}:
                    # Bucket membership stays 'general' (downstream pipelines
                    # read the three classic buckets), but remember the true
                    # category so persisted rows can carry it (P3-11: the
                    # export engine's {artists} section reads tags.category).
                    self.general_tags.append((tag_idx, tag_name))
                    if category != "general":
                        self._general_category_overrides[tag_name] = category
                elif category == "character":
                    self.character_tags.append((tag_idx, tag_name))
                elif category == "rating":
                    normalized = normalize_rating_name(tag_name)
                    self.rating_tags.append((tag_idx, normalized))
                    self.rating_indices[normalized] = tag_idx
            return

        with open(tags_path, "r", encoding="utf-8") as f:
            reader = csv.reader(f)
            rows = list(reader)

        if not rows:
            return

        header = [str(part or "").strip().lower() for part in rows[0]]
        has_named_header = "name" in header and "category" in header
        name_index = header.index("name") if "name" in header else 1
        category_index = header.index("category") if "category" in header else 2
        data_rows = rows[1:] if has_named_header else rows

        for row_idx, parts in enumerate(data_rows):
            if not parts or len(parts) <= max(name_index, category_index):
                continue
            tag_name = parts[name_index]
            try:
                category = int(parts[category_index])
            except ValueError:
                continue
            self.tags.append(tag_name)
            if category == 0:
                self.general_tags.append((row_idx, tag_name))
            elif category == 3:
                self.copyright_tags.append((row_idx, tag_name))
            elif category == 4:
                self.character_tags.append((row_idx, tag_name))
            elif category == 9:
                self.rating_tags.append((row_idx, tag_name))
                self.rating_indices[tag_name] = row_idx

    def _load_pixai_v1_tags(self, tags_path: str) -> None:
        """Load PixAI v1.0 ``tags.json``: ordered categories with offsets.

        Model index = category offset + position in that category's list, the
        same order as the official config.json ``tags``. A file whose counts
        disagree with ``num_classes`` is rejected rather than shifting every tag.
        """
        with open(tags_path, "r", encoding="utf-8") as f:
            metadata = json.load(f)
        expected_total = int(metadata.get("num_classes") or 0)
        for category in metadata.get("categories") or []:
            name = str(category.get("name") or "").strip().lower()
            offset = int(category.get("offset") or 0)
            names = [str(tag) for tag in category.get("tags") or []]
            if len(names) != int(category.get("count", len(names))):
                raise ValueError(
                    f"PixAI tag file {tags_path} lists {len(names)} {name} tags "
                    f"but declares {category.get('count')}."
                )
            self._add_pixai_v1_group(name, offset, names)
        if expected_total and len(self.tags) != expected_total:
            raise ValueError(
                f"PixAI tag file {tags_path} has {count_text(len(self.tags), 'tag')}; the model "
                f"expects {expected_total}."
            )

    def _add_pixai_v1_group(self, name: str, offset: int, names: List[str]) -> None:
        """Take over one category of PixAI v1.0; ``offset`` is the model index of its first tag."""
        for tag_idx, tag_name in enumerate(names, start=offset):
            self.tags.append(tag_name)
            if name == "character":
                self.character_tags.append((tag_idx, tag_name))
            elif name == "copyright":
                self.copyright_tags.append((tag_idx, tag_name))
            elif name == "rating":
                rating = _PIXAI_V1_RATINGS.get(
                    tag_name.lower(), tag_name.split(":", 1)[-1]
                )
                self.rating_tags.append((tag_idx, rating))
                self.rating_indices[rating] = tag_idx
            else:
                self.general_tags.append((tag_idx, tag_name))
                if name in _PIXAI_V1_GENERAL_OVERRIDES:
                    self._general_category_overrides[tag_name] = (
                        _PIXAI_V1_GENERAL_OVERRIDES[name]
                    )

    def _load_haruka_tags(self, tags_path: str) -> None:
        """Load Haruka-Tagger's metadata: ``idx_to_tag`` and ``tag_to_category``.

        The numbers must be exactly 0..N-1 of ``total_tags``: a gap would give
        pictures the wrong names. The ``era_...`` tags are a guess of the year,
        no words of a picture, and are left out.
        """
        with open(tags_path, "r", encoding="utf-8") as f:
            metadata = json.load(f)
        names, categories = metadata.get("idx_to_tag"), metadata.get("tag_to_category")
        if not isinstance(names, dict) or not isinstance(categories, dict):
            raise ValueError(f"{tags_path} is not the tag file of {self.model_name}.")
        total = int(metadata.get("total_tags") or len(names))
        if len(names) != total or any(str(index) not in names for index in range(total)):
            raise ValueError(
                f"Tag file {tags_path} does not number its {count_text(total, 'tag')} 0 to "
                f"{total - 1}, so its tags cannot be matched to the model output."
            )
        for tag_idx in range(total):
            tag_name = str(names[str(tag_idx)])
            category = str(categories.get(tag_name) or "general")
            self.tags.append(tag_name)
            if category == "character":
                self.character_tags.append((tag_idx, tag_name))
            elif category == "copyright":
                self.copyright_tags.append((tag_idx, tag_name))
            elif category == "rating":
                rating = _PIXAI_V1_RATINGS[tag_name.replace("_", ":")]
                self.rating_tags.append((tag_idx, rating))
                self.rating_indices[rating] = tag_idx
            elif category != "year":
                self.general_tags.append((tag_idx, tag_name))
                if category != "general":
                    self._general_category_overrides[tag_name] = category

    def _load_dtq_tags(self, tags_path: str) -> None:
        """Load DanbooruTagQuery's ``tag_to_id.json`` and the categories beside it.

        Model index = the id in ``tag_to_id.json``. The ids must be exactly
        0..N-1: a gap or a repeat would shift every tag after it, so such a file
        is rejected instead of tagging pictures with the wrong names.
        """
        with open(tags_path, "r", encoding="utf-8") as f:
            tag_to_id = json.load(f)
        category_path = os.path.join(os.path.dirname(tags_path), DTQ_CATEGORY_FILE)
        if not os.path.exists(category_path):
            raise ValueError(
                f"{DTQ_CATEGORY_FILE} is missing beside {tags_path}; "
                f"{self.model_name} needs it to tell characters from general tags."
            )
        with open(category_path, "r", encoding="utf-8") as f:
            categories = json.load(f)
        if not isinstance(tag_to_id, dict) or not isinstance(categories, dict):
            raise ValueError(
                f"{tags_path} and {DTQ_CATEGORY_FILE} must each map tag names to "
                "numbers; one of them has another layout."
            )
        try:
            ordered = sorted((int(index), str(tag)) for tag, index in tag_to_id.items())
            codes = {str(tag): int(code or 0) for tag, code in categories.items()}
        except (TypeError, ValueError) as exc:
            raise ValueError(
                f"{tags_path} or {DTQ_CATEGORY_FILE} holds a value that is not a number."
            ) from exc
        if [index for index, _ in ordered] != list(range(len(ordered))):
            raise ValueError(
                f"Tag file {tags_path} does not number its {count_text(len(ordered), 'tag')} 0 to "
                f"{len(ordered) - 1}, so its tags cannot be matched to the model output."
            )
        for tag_idx, tag_name in ordered:
            self.tags.append(tag_name)
            code = codes.get(tag_name, 0)
            if code == 3:
                self.copyright_tags.append((tag_idx, tag_name))
            elif code == 4:
                self.character_tags.append((tag_idx, tag_name))
            else:
                self.general_tags.append((tag_idx, tag_name))
                if code in _DTQ_GENERAL_OVERRIDES:
                    self._general_category_overrides[tag_name] = (
                        _DTQ_GENERAL_OVERRIDES[code]
                    )
