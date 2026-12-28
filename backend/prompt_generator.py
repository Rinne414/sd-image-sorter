"""
Intelligent prompt/tag generator for SD Image Sorter.

Generates random prompts by selecting from categorized tag pools
while respecting semantic exclusion rules and outfit tag sets.
"""
import random
import threading
from typing import Any, Callable, Dict, Iterable, List, Optional, Sequence, Set, Tuple

from tag_rules import (
    categorize_tag,
    is_character_name,
    strip_prompt_emphasis,
    get_exclusion_targets,
    BUILTIN_TAG_SETS,
    BUILTIN_EXCLUSION_RULES,
    WEIGHTED_GROUPS,
    QUALITY_TAGS,
    META_TAGS,
    EXPRESSION_TAGS,
    POSE_TAGS,
    ANGLE_TAGS,
)
from tag_vocab.common_tags import (
    SCENE_TAGS,
    STARTER_BACKGROUNDS,
    STARTER_BODY,
    STARTER_STYLES,
)


# ============================================================
# Danbooru character-count semantics
# ============================================================
# From the official wiki (danbooru.donmai.us/wiki_pages/solo and
# .../wiki_pages/tag_group:character_count):
#   * `solo` means a single character in the whole image. `solo + 1girl` and
#     `solo + 1boy` are the wiki's own examples, so they are NOT conflicts.
#   * Counter tags are split by sex (girl / boy / other), so two characters
#     means two counts — `1girl + 1boy` rules `solo` out.
#   * `solo_focus` is the tag for "more than one character, one is the focus",
#     which makes it correct beside `2girls` and mutually exclusive with `solo`.
#   * `multiple_girls` implies at least two girls.
_SOLO_TAG = "solo"
_SOLO_FOCUS_TAG = "solo_focus"

# Count tags whose presence makes the generator add `solo` for the user.
# Deliberately the same three values the generator has always used.
_SOLO_IMPLYING_COUNT_TAGS = frozenset({"solo", "1girl", "1boy"})


def _build_character_count_tags() -> Dict[str, Tuple[str, int]]:
    """Map every counter tag to (sex, how many characters it implies)."""
    table: Dict[str, Tuple[str, int]] = {}
    for sex, singular in (("girls", "girl"), ("boys", "boy"), ("others", "other")):
        table[f"1{singular}"] = (sex, 1)
        for count in range(2, 6):
            table[f"{count}{sex}"] = (sex, count)
        # Danbooru's open-ended bucket; treated as its lower bound.
        table[f"6+{sex}"] = (sex, 6)
        table[f"multiple_{sex}"] = (sex, 2)
    return table


_CHARACTER_COUNT_TAGS = _build_character_count_tags()
_BREAST_SIZES = ("large_breasts", "medium_breasts", "small_breasts", "flat_chest")
# A frame that ends at the waist shows nothing of a pose that is in the legs.
_CLOSE_FRAMES = frozenset({"upper_body", "close-up", "portrait"})
_LEG_POSES = frozenset({"squatting", "kneeling", "crouching", "walking", "running", "all_fours"})


def _normalize_tag_key(tag: Any) -> str:
    return str(tag or "").strip().lower().replace(" ", "_")


def _unique_tag_keys(tags: Iterable[Any]) -> List[str]:
    keys: List[str] = []
    for tag in tags:
        key = _normalize_tag_key(tag)
        if key and key not in keys:
            keys.append(key)
    return keys


def _max_count_per_sex(tag_keys: Iterable[str]) -> Dict[str, List[Tuple[str, int]]]:
    counts: Dict[str, List[Tuple[str, int]]] = {}
    for key in tag_keys:
        entry = _CHARACTER_COUNT_TAGS.get(key)
        if entry:
            counts.setdefault(entry[0], []).append((key, entry[1]))
    return counts


def implies_multiple_characters(tags: Iterable[Any]) -> bool:
    """True when the tags together claim two or more characters."""
    counts = _max_count_per_sex(_unique_tag_keys(tags))
    return sum(max(count for _key, count in entries) for entries in counts.values()) >= 2


def character_count_violations(tags: Iterable[Any]) -> List[Dict[str, Any]]:
    """Mutually exclusive character-count combinations, shaped like the
    exclusion-rule violations so both flow through one message builder."""
    keys = _unique_tag_keys(tags)
    counts = _max_count_per_sex(keys)
    count_tags = [key for entries in counts.values() for key, _count in entries]
    violations: List[Dict[str, Any]] = []

    for entries in counts.values():
        if len(entries) > 1:
            first, *rest = [key for key, _count in entries]
            violations.append({
                "rule": "Character count",
                "description": "An image has one character count per sex.",
                "triggering_tags": [first],
                "conflicting_tags": rest,
            })

    if _SOLO_TAG in keys and implies_multiple_characters(keys):
        violations.append({
            "rule": "Solo means one character",
            "description": (
                "'solo' is for a single character in the whole image. "
                "Use 'solo_focus' when several are present and one is the focus."
            ),
            "triggering_tags": count_tags,
            "conflicting_tags": [_SOLO_TAG],
        })

    if _SOLO_TAG in keys and _SOLO_FOCUS_TAG in keys:
        violations.append({
            "rule": "Solo versus solo focus",
            "description": "'solo_focus' only applies when more than one character is present.",
            "triggering_tags": [_SOLO_FOCUS_TAG],
            "conflicting_tags": [_SOLO_TAG],
        })

    return violations


def _violation_suggestions(violation: Dict[str, Any]) -> List[str]:
    """One actionable line per conflicting tag."""
    triggering = ", ".join(violation.get("triggering_tags", []))
    return [
        f"Consider removing '{tag}' (conflicts with {triggering} — {violation['rule']})"
        for tag in violation.get("conflicting_tags", [])
    ]


class PromptGenerator:
    """Generate random prompts respecting semantic rules."""

    def __init__(self, db_module=None):
        self.db = db_module
        self._tag_pool: Dict[str, List[Dict[str, Any]]] = {}  # category -> [tags]
        self._tag_sets: List[Dict[str, Any]] = self._normalize_builtin_tag_sets()
        self._exclusion_rules: List[Dict[str, Any]] = self._normalize_builtin_exclusion_rules()
        self._user_exclusion_rules: List[Dict[str, Any]] = []
        self._user_tag_sets: List[Dict[str, Any]] = []
        # The user's own tag -> category choices (tag_categories), by lookup key.
        self._category_overrides: Dict[str, str] = {}
        self._rng: random.Random = random.Random()

    @staticmethod
    def _make_pool_entries(tags: Sequence[str], category: str) -> List[Dict[str, Any]]:
        count = len(tags)
        entries = []
        for idx, tag in enumerate(tags):
            entries.append({
                "tag": tag,
                "count": max(1, count - idx),
                "category": category,
            })
        return entries

    @classmethod
    def _get_builtin_promptlab_pool(cls) -> Dict[str, List[Dict[str, Any]]]:
        outfit_tags: List[str] = []
        for tag_set in BUILTIN_TAG_SETS:
            for member in tag_set.get("tags", []):
                if isinstance(member, dict):
                    tag = str(member.get("tag") or "").strip()
                else:
                    tag = str(member or "").strip()
                if tag and tag not in outfit_tags:
                    outfit_tags.append(tag)

        quality_tags = sorted({str(tag).replace("_", " ") if " " in str(tag) else str(tag) for tag in QUALITY_TAGS})

        return {
            "character": cls._make_pool_entries(
                ["1girl", "1boy", "solo", "multiple_girls", "multiple_boys", "androgynous"],
                "character",
            ),
            "outfit": cls._make_pool_entries(outfit_tags[:40], "outfit"),
            "pose": cls._make_pool_entries([tag for tag, _weight in WEIGHTED_GROUPS.get("pose", [])] or sorted(POSE_TAGS)[:20], "pose"),
            "expression": cls._make_pool_entries([tag for tag, _weight in WEIGHTED_GROUPS.get("expression", [])] or sorted(EXPRESSION_TAGS)[:20], "expression"),
            "angle": cls._make_pool_entries([tag for tag, _weight in WEIGHTED_GROUPS.get("angle", [])] or sorted(ANGLE_TAGS)[:16], "angle"),
            "background": cls._make_pool_entries(STARTER_BACKGROUNDS, "background"),
            "style": cls._make_pool_entries(STARTER_STYLES, "style"),
            "body": cls._make_pool_entries(STARTER_BODY, "body"),
            "quality": cls._make_pool_entries(quality_tags[:16], "quality"),
            "meta": cls._make_pool_entries(sorted(META_TAGS)[:12], "meta"),
        }

    def _merge_builtin_promptlab_pool(self) -> None:
        """Ensure Prompt Lab stays useful even before the user has tagged a library."""
        builtin_pool = self._get_builtin_promptlab_pool()
        global_seen = {
            self._normalize_lookup_key(item.get("tag"))
            for items in self._tag_pool.values()
            for item in items
        }
        for category, fallback_tags in builtin_pool.items():
            existing = self._tag_pool.setdefault(category, [])
            for item in fallback_tags:
                key = self._normalize_lookup_key(item.get("tag"))
                if key in global_seen:
                    continue
                existing.append(dict(item))
                global_seen.add(key)

    def load_from_db(self):
        """Load tag pool from database (all tags with their categories)."""
        if not self.db:
            return

        with self.db.get_db() as conn:
            cursor = conn.cursor()

            # Load all tags with counts
            cursor.execute("""
                SELECT tag, COUNT(*) as count
                FROM tags
                GROUP BY tag
                HAVING count >= 2
                ORDER BY count DESC
            """)
            all_tags = cursor.fetchall()

            # Build tag pool by category
            self._tag_pool = {}
            self._user_tag_sets = []
            self._user_exclusion_rules = []
            for row in all_tags:
                tag = row[0]
                count = row[1]
                category = categorize_tag(tag)
                if category not in self._tag_pool:
                    self._tag_pool[category] = []
                self._tag_pool[category].append({
                    "tag": tag,
                    "count": count,
                    "category": category,
                })

            # Load user-defined tag categories
            cursor.execute("SELECT tag, category, subcategory FROM tag_categories WHERE is_user_defined = 1")
            overrides = {
                self._normalize_lookup_key(row[0]): row[1]
                for row in cursor.fetchall()
                if str(row[0] or "").strip() and str(row[1] or "").strip()
            }
            self._category_overrides = overrides
            if overrides:
                rebuilt_pool: Dict[str, List[Dict[str, Any]]] = {}
                for cat_tags in self._tag_pool.values():
                    for tag_info in cat_tags:
                        target_category = overrides.get(
                            self._normalize_lookup_key(tag_info.get("tag")),
                            tag_info["category"],
                        )
                        normalized_tag_info = dict(tag_info)
                        normalized_tag_info["category"] = target_category
                        rebuilt_pool.setdefault(target_category, []).append(normalized_tag_info)
                self._tag_pool = rebuilt_pool

            self._merge_builtin_promptlab_pool()

            # Load user-defined tag sets
            cursor.execute("SELECT id, name, description, category FROM tag_sets")
            sets = cursor.fetchall()
            for s in sets:
                set_id, name, desc, category = s[0], s[1], s[2], s[3]
                cursor.execute(
                    "SELECT tag, weight, is_required FROM tag_set_members WHERE set_id = ?",
                    (set_id,)
                )
                members = cursor.fetchall()
                self._user_tag_sets.append({
                    "id": set_id,
                    "name": name,
                    "category": category,
                    "description": desc,
                    "tags": [
                        {"tag": m[0], "weight": m[1], "required": bool(m[2])}
                        for m in members
                    ]
                })

            # Load user-defined exclusion rules
            cursor.execute("SELECT id, rule_name, description FROM tag_exclusions")
            rules = cursor.fetchall()
            for r in rules:
                rule_id, rule_name, desc = r[0], r[1], r[2]
                cursor.execute(
                    "SELECT condition_tag, condition_type FROM tag_exclusion_conditions WHERE exclusion_id = ?",
                    (rule_id,)
                )
                conditions = [{"tag": c[0], "type": c[1]} for c in cursor.fetchall()]

                cursor.execute(
                    "SELECT excluded_tag, excluded_category FROM tag_exclusion_targets WHERE exclusion_id = ?",
                    (rule_id,)
                )
                targets = [
                    {"tag": t[0], "category": t[1]}
                    for t in cursor.fetchall()
                ]

                self._user_exclusion_rules.append({
                    "id": rule_id,
                    "name": rule_name,
                    "description": desc,
                    "conditions": conditions,
                    "targets": targets,
                })

    def _category_of(self, tag: str) -> str:
        """A tag's category, honouring the user's own category choices."""
        key = self._normalize_lookup_key(strip_prompt_emphasis(tag))
        return self._category_overrides.get(key) or categorize_tag(tag)

    def _exclusions(self, active_tag_set: Set[str], rules: List[dict]) -> Set[str]:
        """Tags the rules exclude now; a category target covers its whole category."""
        return get_exclusion_targets(active_tag_set, rules, categorize=self._category_of)

    def _fits(self, active_tag_set: Set[str], rules: List[dict]) -> Callable[[str], bool]:
        """Whether a tag to be drawn goes with the prompt so far.

        The exclusions say what the prompt forbids; this is the other way round: "closed_eyes" is not
        drawn for somebody whose blue eyes stand in the prompt already.
        """
        standing = {_normalize_tag_key(tag) for tag in active_tag_set}
        starters = [
            _normalize_tag_key(condition["tag"])
            for rule in rules
            for condition in rule.get("conditions", [])
            if condition.get("type", "present") == "present"
        ]
        before = self._exclusions(active_tag_set, rules)

        def fits(tag: str) -> bool:
            key = _normalize_tag_key(tag)
            if (key in _CLOSE_FRAMES and standing & _LEG_POSES) or (key in _LEG_POSES and standing & _CLOSE_FRAMES):
                return False
            if not any(starter in key for starter in starters):
                return True
            after = self._exclusions(active_tag_set | {tag}, rules)
            return not any(other in after and other not in before for other in standing)

        return fits

    def _is_scene(self, tag: str) -> bool:
        """A place, a time or a plain ground; or what the user put among the backgrounds."""
        key = _normalize_tag_key(tag)
        return key.endswith("_background") or key in SCENE_TAGS or key in self._category_overrides

    def get_all_rules(self) -> List[dict]:
        """Get all exclusion rules (built-in + user-defined)."""
        return self._exclusion_rules + self._user_exclusion_rules

    def get_all_tag_sets(self) -> List[dict]:
        """Get all tag sets (built-in + user-defined)."""
        return self._tag_sets + self._user_tag_sets

    def get_tag_pool(self) -> Dict[str, List[dict]]:
        """Get the tag pool organized by category."""
        return dict(self._tag_pool)

    def _append_tag(self, selected_tags: List[dict], seen_tags: Set[str], tag: Any, category: str) -> bool:
        """Append a tag once, preserving the first category assignment.

        Returns whether the tag was actually added, so callers can keep a
        parallel exclusion set in step without appending a duplicate.
        """
        safe_tag = str(tag or "").strip()
        if not safe_tag:
            return False

        normalized = _normalize_tag_key(safe_tag)
        if normalized in seen_tags:
            return False

        selected_tags.append({"tag": safe_tag, "category": category})
        seen_tags.add(normalized)
        return True

    def _select_tag(
        self,
        selected_tags: List[dict],
        seen_tags: Set[str],
        active_set: Set[str],
        tag: Any,
        category: str,
    ) -> bool:
        """Append a tag once and mirror it into the exclusion-rule set."""
        added = self._append_tag(selected_tags, seen_tags, tag, category)
        if added:
            active_set.add(selected_tags[-1]["tag"])
        return added

    @staticmethod
    def _drop_injected_solo(selected_tags: List[dict], *tag_sets: Set[str]) -> None:
        """Remove the `solo` the generator added when the configuration turned
        out to ask for more than one character, keeping the given bookkeeping
        sets (exclusion set, dedupe set) in step.

        Only ever called for a generator-injected `solo`: a `solo` the user
        chose himself is reported as a conflict instead of being discarded
        behind his back.
        """
        selected_tags[:] = [
            entry for entry in selected_tags
            if _normalize_tag_key(entry["tag"]) != _SOLO_TAG
        ]
        for tag_set in tag_sets:
            for tag in {tag for tag in tag_set if _normalize_tag_key(tag) == _SOLO_TAG}:
                tag_set.discard(tag)

    def _normalize_manual_categories(self, raw_categories: Any) -> Dict[str, Dict[str, Any]]:
        """Normalize slot-based Prompt Lab categories from the API payload."""
        if not isinstance(raw_categories, dict):
            return {}

        normalized: Dict[str, Dict[str, Any]] = {}
        for category, value in raw_categories.items():
            if not isinstance(value, dict):
                continue

            tags = [
                str(tag).strip()
                for tag in value.get("tags", [])
                if str(tag or "").strip()
            ]
            if not tags:
                continue

            normalized[str(category)] = {
                "tags": tags,
                "weight": value.get("weight", 1.0),
                "locked": bool(value.get("locked", False)),
            }
        return normalized

    def _resolve_tag_sets(self, tag_set_refs: Any) -> List[dict]:
        """Resolve tag sets by API id or name."""
        if not isinstance(tag_set_refs, list):
            return []

        resolved: List[dict] = []
        all_sets = self.get_all_tag_sets()
        lookup = {}
        for idx, tag_set in enumerate(all_sets, start=1):
            lookup[str(idx)] = tag_set
            tag_set_id = tag_set.get("id")
            if tag_set_id is not None:
                lookup[str(tag_set_id)] = tag_set
            lookup[str(tag_set.get("name", "")).strip().lower()] = tag_set

        for ref in tag_set_refs:
            key = str(ref or "").strip()
            if not key:
                continue
            matched = lookup.get(key) or lookup.get(key.lower())
            if matched and matched not in resolved:
                resolved.append(matched)
        return resolved

    @staticmethod
    def _normalize_lookup_key(value: Any) -> str:
        return str(value or "").strip().lower().replace(" ", "_")

    @classmethod
    def _make_builtin_id(cls, prefix: str, value: Any, fallback_index: int) -> str:
        normalized = cls._normalize_lookup_key(value)
        if not normalized:
            normalized = str(fallback_index)
        return f"{prefix}:{normalized}"

    @classmethod
    def _normalize_builtin_tag_sets(cls) -> List[Dict[str, Any]]:
        normalized_sets: List[Dict[str, Any]] = []
        for idx, tag_set in enumerate(BUILTIN_TAG_SETS, start=1):
            normalized_sets.append({
                **tag_set,
                "id": tag_set.get("id") or cls._make_builtin_id("builtin-tag-set", tag_set.get("name"), idx),
            })
        return normalized_sets

    @classmethod
    def _normalize_builtin_exclusion_rules(cls) -> List[Dict[str, Any]]:
        normalized_rules: List[Dict[str, Any]] = []
        for idx, rule in enumerate(BUILTIN_EXCLUSION_RULES, start=1):
            normalized_rules.append({
                **rule,
                "id": rule.get("id") or cls._make_builtin_id("builtin-exclusion", rule.get("name"), idx),
            })
        return normalized_rules

    def _generate_from_manual_categories(self, config: Dict[str, Any]) -> Dict[str, Any]:
        """Generate a prompt from explicitly selected Prompt Lab slots."""
        selected_tags: List[dict] = []
        seen_tags: Set[str] = set()
        all_rules = self.get_all_rules()

        categories = self._normalize_manual_categories(config.get("categories"))
        tag_sets = self._resolve_tag_sets(config.get("tag_sets"))

        manual_quality = categories.get("quality", {}).get("tags", [])
        if manual_quality:
            for tag in manual_quality:
                self._append_tag(selected_tags, seen_tags, tag, "quality")
        else:
            quality_preset = config.get("quality_preset", "high")
            if quality_preset == "high":
                quality = ["masterpiece", "best_quality", "very_aesthetic", "absurdres", "newest"]
            elif quality_preset == "medium":
                quality = ["best_quality", "highres"]
            else:
                quality = []

            for tag in quality:
                self._append_tag(selected_tags, seen_tags, tag, "quality")

        count_tag = str(config.get("count_tag", "1girl") or "").strip()
        injected_solo = False
        if count_tag:
            self._append_tag(selected_tags, seen_tags, count_tag, "meta")
            if _normalize_tag_key(count_tag) in _SOLO_IMPLYING_COUNT_TAGS:
                injected_solo = self._append_tag(selected_tags, seen_tags, "solo", "meta")

        # Required members always; optional ones are drawn by their weight from
        # the seeded generator, as in the automatic mode, so the seed and the
        # number of prompts mean something here too. A draw is made for every
        # optional member so a duplicate cannot shift the seeded sequence.
        drew_optional = False
        for tag_set in tag_sets:
            for member in tag_set.get("tags", []):
                if isinstance(member, dict):
                    tag = member.get("tag")
                    category = member.get("category") or tag_set.get("category") or "outfit"
                    required = member.get("required", True)
                    if not required:
                        drew_optional = True
                        if self._rng.random() >= float(member.get("weight", 1.0)):
                            continue
                else:
                    tag = member
                    category = tag_set.get("category") or "outfit"
                self._append_tag(selected_tags, seen_tags, tag, str(category))

        ordered_categories = [
            "character", "artist", "style", "outfit", "pose", "expression",
            "body", "angle", "background", "quality",
        ]
        remaining_categories = [
            category for category in categories.keys()
            if category not in ordered_categories
        ]

        for category in ordered_categories + sorted(remaining_categories):
            if category == "quality":
                continue
            for tag in categories.get(category, {}).get("tags", []):
                self._append_tag(selected_tags, seen_tags, tag, category)

        # A slot the user filled may ask for more than one character, in which
        # case the `solo` added above was the generator's own doing and must go
        # rather than contradict him.
        if injected_solo and implies_multiple_characters(
            entry["tag"] for entry in selected_tags
        ):
            self._drop_injected_solo(selected_tags, seen_tags)

        prompt_parts = self._order_tags(selected_tags)
        positive_prompt = ", ".join(prompt_parts)
        negative_prompt = self._generate_negative(config) if config.get("include_negative", True) else ""

        validation = self.validate_prompt(prompt_parts)
        active_tag_set = {tag.lower().replace(" ", "_") for tag in prompt_parts}

        return {
            "positive_prompt": positive_prompt,
            "negative_prompt": negative_prompt,
            "tags_used": selected_tags,
            "exclusions_applied": list(self._exclusions(active_tag_set, all_rules)),
            "warnings": validation.get("suggestions", []),
            # Slots alone draw nothing: the seed and the number of prompts
            # cannot change this prompt (the page says so).
            "random_part": drew_optional,
        }

    def generate(self, config: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """
        Generate a random prompt based on configuration.

        Config options:
            character: str or None (specific character or random)
            outfit: str or None (specific outfit set name or random)
            pose: str or None (specific or random)
            expression: str or None (specific or random)
            angle: str or None (specific or random)
            background: str or None (specific or random)
            style: str or None (specific or random)
            artist: str or None (specific or random or none)
            quality_preset: str ("high", "medium", "none")
            count_tag: str ("1girl", "2girls", etc., or "library": the one the library has more of)
            action: str or None (specific or random; None adds none)
            kept_tags: [str] (stand in the prompt already: nothing drawn repeats or contradicts them)
            nsfw: bool (allow NSFW tags)
            include_negative: bool (generate negative prompt too)
            seed: int or None (for reproducible generation)

        Returns:
            {
                "positive_prompt": str,
                "negative_prompt": str,
                "tags_used": [{"tag": str, "category": str}],
                "exclusions_applied": [str],
                "warnings": [str],
                "random_part": bool,  # False: nothing was drawn (slots only)
            }
        """
        if config is None:
            config = {}

        # Set seed for reproducibility if provided
        self._rng = random.Random(config.get("seed"))

        if config.get("categories") or config.get("tag_sets"):
            return self._generate_from_manual_categories(config)

        selected_tags = []
        active_tag_set = set()
        # Every slot appends through _select_tag, so a tag chosen in two
        # different slots (character and count_tag both "1girl" is the default
        # configuration) is emitted once. A repeated token silently re-weights
        # the concept in Stable Diffusion.
        kept_tags = [str(tag).strip() for tag in config.get("kept_tags") or [] if str(tag or "").strip()]
        seen_tags: Set[str] = {_normalize_tag_key(tag) for tag in kept_tags}
        active_tag_set.update(kept_tags)
        warnings = []
        all_rules = self.get_all_rules()

        # Step 1: Quality tags
        quality_preset = config.get("quality_preset", "high")
        if quality_preset == "high":
            quality = ["masterpiece", "best_quality", "very_aesthetic", "absurdres", "newest"]
        elif quality_preset == "medium":
            quality = ["best_quality", "highres"]
        else:
            quality = []

        for q in quality:
            self._select_tag(selected_tags, seen_tags, active_tag_set, q, "quality")

        # Step 2: Count/meta tag
        count_tag = config.get("count_tag", "1girl")
        if count_tag == "library":
            count_tag = self._usual_count_tag()
        injected_solo = False
        if count_tag:
            self._select_tag(selected_tags, seen_tags, active_tag_set, count_tag, "meta")
            if _normalize_tag_key(count_tag) in _SOLO_IMPLYING_COUNT_TAGS:
                injected_solo = self._select_tag(
                    selected_tags, seen_tags, active_tag_set, _SOLO_TAG, "meta"
                )

        # Step 3: Character (optional)
        character = config.get("character")
        has_drawn_name = any(is_character_name(tag) for tag in kept_tags)
        if character == "random":
            names = [t for t in self._tag_pool.get("character", []) if is_character_name(t["tag"])]
            if names:
                chosen = self._rng.choices(names, weights=[t["count"] for t in names], k=1)[0]
                has_drawn_name = self._select_tag(
                    selected_tags, seen_tags, active_tag_set, chosen["tag"], "character"
                ) or has_drawn_name
        elif character and character != "none":
            self._select_tag(selected_tags, seen_tags, active_tag_set, character, "character")

        # Step 4: Outfit set
        outfit = config.get("outfit")
        all_sets = self.get_all_tag_sets()

        if outfit == "random" and all_sets:
            nsfw = config.get("nsfw", False)
            excluded = self._exclusions(active_tag_set, all_rules)
            available_sets = [s for s in all_sets if not any(
                member.get("required") and _normalize_tag_key(member["tag"]) in excluded for member in s["tags"]
            )]
            if not nsfw:
                available_sets = [s for s in available_sets if s["name"] not in ("Nude", "Lingerie")]
            if available_sets:
                chosen_set = self._rng.choice(available_sets)
                self._apply_tag_set(chosen_set, selected_tags, active_tag_set, seen_tags, excluded)
        elif outfit and outfit != "none":
            matching_sets = [s for s in all_sets if s["name"] == outfit]
            if matching_sets:
                self._apply_tag_set(matching_sets[0], selected_tags, active_tag_set, seen_tags)
            else:
                # Treat as a raw tag
                self._select_tag(selected_tags, seen_tags, active_tag_set, outfit, "outfit")

        # Step 5: Pose (with exclusion checking)
        excluded = self._exclusions(active_tag_set, all_rules)
        pose = config.get("pose")
        pose_tag = self._pick_from_category(
            "pose", pose, excluded, WEIGHTED_GROUPS.get("pose"), self._fits(active_tag_set, all_rules)
        )
        if pose_tag:
            self._select_tag(selected_tags, seen_tags, active_tag_set, pose_tag, "pose")
            # Recompute exclusions with new tag
            excluded = self._exclusions(active_tag_set, all_rules)

        # Step 6: Camera angle
        angle = config.get("angle")
        angle_tag = self._pick_from_category(
            "angle", angle, excluded, WEIGHTED_GROUPS.get("angle"), self._fits(active_tag_set, all_rules)
        )
        if angle_tag:
            self._select_tag(selected_tags, seen_tags, active_tag_set, angle_tag, "angle")
            excluded = self._exclusions(active_tag_set, all_rules)

        # Step 7: Body features (hair, eyes - respecting exclusions)
        body = config.get("body")
        # Somebody drawn by name brings their own hair and eyes.
        if body != "none" and not has_drawn_name:
            not_his = set() if self._has_a_girl(active_tag_set) else set(_BREAST_SIZES)
            body_tags = self._pick_body_features(excluded | not_his)
            for bt in body_tags:
                self._select_tag(selected_tags, seen_tags, active_tag_set, bt, "body")
            excluded = self._exclusions(active_tag_set, all_rules)

        # Step 8: Expression (respecting exclusions)
        expression = config.get("expression")
        expr_tag = self._pick_from_category(
            "expression", expression, excluded, WEIGHTED_GROUPS.get("expression"), self._fits(active_tag_set, all_rules)
        )
        if expr_tag:
            self._select_tag(selected_tags, seen_tags, active_tag_set, expr_tag, "expression")
            excluded = self._exclusions(active_tag_set, all_rules)

        if config.get("action"):
            action_tag = self._pick_from_category(
                "action", config["action"], excluded, fits=self._fits(active_tag_set, all_rules)
            )
            if action_tag:
                self._select_tag(selected_tags, seen_tags, active_tag_set, action_tag, "action")
                excluded = self._exclusions(active_tag_set, all_rules)

        # Step 9: Background
        background = config.get("background")
        bg_tag = self._pick_from_category(
            "background", background, excluded, fits=self._fits(active_tag_set, all_rules)
        )
        if bg_tag:
            self._select_tag(selected_tags, seen_tags, active_tag_set, bg_tag, "background")
            excluded = self._exclusions(active_tag_set, all_rules)

        # Step 10: Style/artist (optional)
        artist = config.get("artist")
        if artist == "random" and "artist" in self._tag_pool:
            artist_tags = self._tag_pool["artist"]
            if artist_tags:
                chosen = self._rng.choice(artist_tags)
                self._append_tag(selected_tags, seen_tags, chosen["tag"], "artist")

        style = config.get("style")
        style_tag = self._pick_from_category(
            "style", style, excluded, fits=self._fits(active_tag_set, all_rules)
        )
        if style_tag:
            self._append_tag(selected_tags, seen_tags, style_tag, "style")

        # A character slot, outfit set or random pick may ask for more than one
        # character, in which case the `solo` added in step 2 was the
        # generator's own contribution and must not contradict the user.
        if injected_solo and implies_multiple_characters(
            [*kept_tags, *(entry["tag"] for entry in selected_tags)]
        ):
            self._drop_injected_solo(selected_tags, active_tag_set, seen_tags)

        # Build prompt string with conventional ordering
        prompt_parts = self._order_tags(selected_tags)
        positive_prompt = ", ".join(prompt_parts)

        # Generate negative prompt
        negative_prompt = ""
        if config.get("include_negative", True):
            negative_prompt = self._generate_negative(config)

        # Check for warnings
        excluded_final = self._exclusions(active_tag_set, all_rules)
        # Walk the prompt's tags: a category target has no list of its own.
        exclusions_applied = sorted(t for t in active_tag_set if t in excluded_final)
        if exclusions_applied:
            for ex in exclusions_applied:
                warnings.append(f"Tag '{ex}' conflicts with other selected tags")

        # A contradiction the user configured himself (say count_tag `1girl`
        # with character `2girls`) is reported rather than silently resolved —
        # dropping one of his own choices would hand him a prompt he did not
        # ask for.
        for violation in character_count_violations(prompt_parts):
            warnings.extend(_violation_suggestions(violation))

        return {
            "positive_prompt": positive_prompt,
            "negative_prompt": negative_prompt,
            "tags_used": selected_tags,
            "exclusions_applied": list(excluded_final),
            "warnings": warnings,
            "random_part": True,
        }

    def validate_prompt(self, tags: List[str]) -> Dict[str, Any]:
        """
        Check a set of tags for rule violations.

        Returns:
            {
                "valid": bool,
                "violations": [{"rule": str, "conflicting_tags": [str]}],
                "suggestions": [str],
            }
        """
        active_set = set(t.lower().replace(" ", "_") for t in tags)
        all_rules = self.get_all_rules()
        violations = []
        suggestions = []

        for rule in all_rules:
            conditions = rule.get("conditions", [])
            targets = rule.get("targets", [])

            # Check if conditions are met
            conditions_met = True
            triggering_tags = []
            for cond in conditions:
                cond_tag = cond["tag"].lower().replace(" ", "_")
                tag_present = cond_tag in active_set
                if cond.get("type", "present") == "present" and not tag_present:
                    conditions_met = False
                    break
                if tag_present:
                    triggering_tags.append(cond_tag)

            if conditions_met:
                conflicting = []
                for target in targets:
                    target_tag = target.get("tag", "").lower().replace(" ", "_")
                    if target_tag and target_tag in active_set:
                        conflicting.append(target_tag)

                if conflicting:
                    violations.append({
                        "rule": rule["name"],
                        "description": rule.get("description", ""),
                        "triggering_tags": triggering_tags,
                        "conflicting_tags": conflicting,
                    })

        # Character-count contradictions are semantic, not rule-table driven:
        # no exclusion rule can express "solo means exactly one character".
        violations.extend(character_count_violations(tags))

        for v in violations:
            suggestions.extend(_violation_suggestions(v))

        return {
            "valid": len(violations) == 0,
            "violations": violations,
            "suggestions": suggestions,
        }

    def _usual_count_tag(self) -> str:
        """One girl or one boy, whichever the library has more of."""
        counts = {t["tag"]: t["count"] for t in self._tag_pool.get("character", [])}
        return "1boy" if counts.get("1boy", 0) > counts.get("1girl", 0) else "1girl"

    def _apply_tag_set(
        self,
        tag_set: dict,
        selected_tags: list,
        active_set: set,
        seen_tags: Optional[Set[str]] = None,
        excluded: Iterable[str] = (),
    ):
        """Apply a tag set, adding required tags and randomly selecting optional ones that nothing excludes.

        ``self._rng.random()`` is drawn for every optional member whether or not
        the tag is a duplicate, so deduplication cannot shift the seeded
        sequence and break reproducible generation.
        """
        if seen_tags is None:
            seen_tags = {_normalize_tag_key(entry["tag"]) for entry in selected_tags}
        for member in tag_set["tags"]:
            tag = member["tag"]
            weight = member.get("weight", 1.0)
            required = member.get("required", False)

            if (required or self._rng.random() < weight) and _normalize_tag_key(tag) not in excluded:
                self._select_tag(selected_tags, seen_tags, active_set, tag, "outfit")

    def _pick_from_category(
        self,
        category: str,
        user_choice: Optional[str],
        excluded: Set[str],
        weighted_options: Optional[List[Tuple[str, int]]] = None,
        fits: Callable[[str], bool] = lambda _tag: True,
    ) -> Optional[str]:
        """Pick a tag from a category, respecting exclusions; ``fits`` is asked only about what is drawn."""
        if user_choice == "none":
            return None
        if user_choice and user_choice != "random":
            tag_lower = user_choice.lower().replace(" ", "_")
            if tag_lower not in excluded:
                return user_choice
            return None

        # Use weighted options if available
        if weighted_options:
            available = [
                (tag, weight) for tag, weight in weighted_options
                if tag.lower().replace(" ", "_") not in excluded and fits(tag)
            ]
            if available:
                tags, weights = zip(*available)
                return self._rng.choices(tags, weights=weights, k=1)[0]

        # Fall back to tag pool
        if category in self._tag_pool:
            available_tags = [
                t for t in self._tag_pool[category]
                if t["tag"].lower().replace(" ", "_") not in excluded and fits(t["tag"])
            ]
            if category == "background":
                available_tags = [t for t in available_tags if self._is_scene(t["tag"])] or available_tags
            if available_tags:
                # Weight by frequency in library
                freq_weights = [t["count"] for t in available_tags]
                chosen = self._rng.choices(available_tags, weights=freq_weights, k=1)[0]
                return chosen["tag"]

        return None

    @staticmethod
    def _has_a_girl(active_tag_set: Set[str]) -> bool:
        """False only when the prompt says that there are boys and no girls in it."""
        counts = map(_CHARACTER_COUNT_TAGS.get, map(_normalize_tag_key, active_tag_set))
        sexes = {sex for sex, _count in filter(None, counts)}
        return sexes != {"boys"}

    def _pick_body_features(self, excluded: Set[str]) -> List[str]:
        """Pick random body features (hair color, eye color, etc.)."""
        features = []

        # Pick a hair color
        hair_colors = [
            "blonde_hair", "brown_hair", "black_hair", "white_hair",
            "red_hair", "pink_hair", "blue_hair", "silver_hair",
            "purple_hair", "green_hair",
        ]
        available_hair = [h for h in hair_colors if h not in excluded]
        if available_hair:
            features.append(self._rng.choice(available_hair))

        # Pick a hair length
        hair_lengths = ["long_hair", "short_hair", "medium_hair", "very_long_hair"]
        features.append(self._rng.choice(hair_lengths))

        # Pick an eye color
        eye_colors = [
            "blue_eyes", "red_eyes", "green_eyes", "brown_eyes",
            "purple_eyes", "yellow_eyes", "golden_eyes",
        ]
        available_eyes = [e for e in eye_colors if e not in excluded]
        if available_eyes:
            features.append(self._rng.choice(available_eyes))

        # Maybe add breast size (50% chance, only for female characters)
        if self._rng.random() < 0.3:
            available_sizes = [s for s in _BREAST_SIZES if s not in excluded]
            if available_sizes:
                features.append(self._rng.choice(available_sizes))

        return features

    def _order_tags(self, tags: List[dict]) -> List[str]:
        """Order tags in conventional SD prompt ordering."""
        order = [
            "quality", "style", "artist", "meta", "character",
            "body", "outfit", "pose", "expression", "action",
            "angle", "background", "rating",
        ]
        category_order = {cat: i for i, cat in enumerate(order)}

        sorted_tags = sorted(
            tags,
            key=lambda t: category_order.get(t.get("category", "unknown"), 99)
        )
        return [t["tag"] for t in sorted_tags]

    def _generate_negative(self, config: dict) -> str:
        """Generate a negative prompt based on quality preset."""
        quality = config.get("quality_preset", "high")

        if quality == "high":
            return (
                "worst quality, low quality, bad quality, lowres, "
                "bad anatomy, bad hands, extra fingers, fewer fingers, "
                "missing fingers, extra arms, extra legs, "
                "blurry, jpeg artifacts, signature, watermark, text, "
                "username, logo, censored, bar_censor, mosaic_censoring"
            )
        elif quality == "medium":
            return (
                "worst quality, low quality, blurry, "
                "bad anatomy, extra fingers, watermark, text"
            )
        return ""


# Singleton instance
_generator = None
_generator_lock = threading.Lock()


def get_generator(db_module=None) -> PromptGenerator:
    """Get the singleton prompt generator instance."""
    global _generator
    with _generator_lock:
        if _generator is None:
            made = PromptGenerator(db_module=db_module)
            if db_module:
                made.load_from_db()
            # Known to others only once it holds its tags.
            _generator = made
        return _generator
