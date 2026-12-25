"""Unit tests for tag_rules.categorize_tag danbooru metatag handling.

Guards the v3.3.x dataset-maker tag-color/group feature: every tag must land in
one of the 14 categories the frontend renders, and the unambiguous danbooru
colon/score metatags must not fall through to 'unknown'.
"""
import csv
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))

import tag_rules  # noqa: E402
from tag_rules import categorize_tag, strip_prompt_emphasis  # noqa: E402
from tag_vocab import common_tags  # noqa: E402

CATEGORIES = {
    "character", "artist", "outfit", "pose", "body", "expression",
    "background", "action", "style", "quality", "meta", "rating", "angle", "unknown",
}


def test_danbooru_rating_metatag_is_rating():
    assert categorize_tag("rating:safe") == "rating"
    assert categorize_tag("rating:questionable") == "rating"
    assert categorize_tag("rating:explicit") == "rating"


def test_score_metatags_are_quality():
    assert categorize_tag("score:8") == "quality"
    assert categorize_tag("score_9") == "quality"
    assert categorize_tag("score_8_up") == "quality"


def test_score_prefix_does_not_overmatch_real_words():
    # "scoreboard" must NOT be miscategorized as quality by the score_ prefix rule.
    assert categorize_tag("scoreboard") != "quality"


@pytest.mark.parametrize(
    ("tag", "category"),
    [
        ("sweater", "outfit"),
        ("green_sweater", "outfit"),
        ("wide sleeves", "outfit"),
        ("scarf", "outfit"),
        ("lace-trimmed_dress", "outfit"),
        ("sweat", "expression"),
        ("wet_clothes", "outfit"),
        ("heart", "background"),
        ("blurry", "style"),
        ("border", "meta"),
        ("collage", "meta"),
        ("colored_inner_hair", "body"),
        ("dark-skinned_male", "body"),
        ("alternate_costume", "outfit"),
        ("light_smile", "expression"),
        ("mosaic_censoring", "meta"),
    ],
)
def test_common_tags_are_not_read_by_a_part_of_their_name(tag, category):
    assert categorize_tag(tag) == category


def test_the_table_of_common_tags_says_each_tag_once_and_only_what_the_patterns_get_wrong(monkeypatch):
    words = [tag for tags in common_tags._BY_CATEGORY.values() for tag in tags.split()]
    assert len(words) == len(set(words))
    assert set(common_tags._BY_CATEGORY) <= CATEGORIES
    monkeypatch.setattr(tag_rules, "COMMON_TAG_CATEGORIES", {})
    # The tag lists of downloaded taggers know some of them too; not every PC has those.
    monkeypatch.setattr(tag_rules, "_booru_tag_categories", {})
    needless = [tag for tag, category in common_tags.COMMON_TAG_CATEGORIES.items() if categorize_tag(tag) == category]
    assert not needless


def test_artist_prompt_prefixes_are_artist():
    # SDXL convention and Anima-style "@name" triggers are style/artist prompts.
    assert categorize_tag("artist:wlop") == "artist"
    assert categorize_tag("@xuyoudian") == "artist"
    assert categorize_tag("@Some Artist") == "artist"


def test_bare_at_sign_is_not_artist():
    assert categorize_tag("@") != "artist"


def test_common_tags_keep_expected_groups():
    expected = {
        "masterpiece": "quality",
        "1girl": "character",
        "solo": "character",
        "multiple_girls": "character",
        "blue_eyes": "body",
        "school_uniform": "outfit",
        "standing": "pose",
        "smile": "expression",
        "from_above": "angle",
        "holding": "action",
        "outdoors": "background",
        "watercolor": "style",
    }
    for tag, cat in expected.items():
        assert categorize_tag(tag) == cat, f"{tag} -> {categorize_tag(tag)} (expected {cat})"


def test_tagger_vocab_general_tags_get_semantic_groups():
    expected = {
        "anime girl": "character",
        "transparent_background": "background",
        "yellow_background": "background",
        "building": "background",
        "bush": "background",
        "burger": "background",
        "power_lines": "background",
        "utility_pole": "background",
        "facial_mark": "body",
        "thick_eyebrows": "body",
        "pectorals": "body",
        "cardigan": "outfit",
        "backpack": "outfit",
        "helmet": "outfit",
        "floral_print": "outfit",
        "single_thighhigh": "outfit",
        "leg_up": "pose",
        "own_hands_together": "pose",
        "hand_on_another's_face": "pose",
        "facing_viewer": "pose",
        "interlocked_fingers": "pose",
        "arm_behind_back": "pose",
        "short_twintails": "body",
        "multiple_tails": "body",
        "single_horn": "body",
        "cropped_torso": "body",
        "cherry_blossoms": "background",
        "scenery": "background",
        "full_moon": "background",
        "katana": "action",
        "pantyshot": "angle",
        "erection": "body",
        "lace": "outfit",
        "mary_janes": "outfit",
        "outline": "style",
        "motion_lines": "meta",
        ";d": "expression",
        ":<": "expression",
        ":t": "expression",
        "tomato": "background",
        "bulge": "body",
        "partially_unzipped": "outfit",
        "double_v": "pose",
        "blue_halo": "body",
        "looking_ahead": "expression",
        "straight-on": "angle",
        "pov_hands": "angle",
        "aged_up": "character",
        "minigirl": "character",
        "brother_and_sister": "character",
        "v_arms": "pose",
        "spread_arms": "pose",
        "top-down_bottom-up": "pose",
        "+_+": "expression",
        "=_=": "expression",
        "halloween": "style",
        "alternate_color": "style",
        "zoom_layer": "meta",
        "teddy_bear": "background",
        "popsicle": "background",
        "chopsticks": "background",
        "spoon": "background",
        "camera": "background",
        "sportswear": "outfit",
        "bandana": "outfit",
        "mustache": "body",
        "eyeliner": "body",
        "bespectacled": "outfit",
        "gakuran": "outfit",
        "geta": "outfit",
        "tabi": "outfit",
        "bodystocking": "outfit",
        "tube_top": "outfit",
        "mittens": "outfit",
        "wristwatch": "outfit",
        "haori": "outfit",
        "shota": "character",
        "android": "character",
        "nun": "character",
        "angel": "character",
        "witch": "character",
        "fairy": "character",
        "vampire": "character",
        "yokozuwari": "pose",
        "leg_lift": "pose",
        "on_one_knee": "pose",
        "on_ground": "pose",
        "open_hand": "pose",
        "partially_visible_vulva": "body",
        "lactation": "body",
        "antlers": "body",
        "scales": "body",
        "whisker_markings": "body",
        "facepaint": "body",
        "basket": "background",
        "car": "background",
        "pen": "background",
        "controller": "background",
        "cable": "background",
        "tatami": "background",
        "torii": "background",
        "architecture": "background",
        "red_moon": "background",
        "dildo": "action",
        "gangbang": "action",
        "headpat": "action",
        "bukkake": "action",
        "shibari": "action",
        "imminent_penetration": "action",
        "public_indecency": "action",
        "orgasm": "action",
        "smug": "expression",
        "talking": "expression",
        "wince": "expression",
        "0_0": "expression",
        "zzz": "expression",
        "silent_comic": "meta",
        "3koma": "meta",
        "company_connection": "meta",
        "name_connection": "meta",
        "gameplay_mechanics": "meta",
        "bad_anatomy": "quality",
        "limited_palette": "style",
        "electricity": "style",
        "cheerleader": "outfit",
        "name_tag": "outfit",
        "ear_ornament": "outfit",
        "harness": "outfit",
        "greaves": "outfit",
        "single_shoe": "outfit",
        "negligee": "outfit",
        "tutu": "outfit",
        "uwabaki": "outfit",
        "presenting": "pose",
        "thumbs_up": "pose",
        "head_down": "pose",
        "between_fingers": "pose",
        "reclining": "pose",
        "annoyed": "expression",
        "nervous": "expression",
        "moaning": "expression",
        "shouting": "expression",
        "yawning": "expression",
        "panicking": "expression",
        "gyaru": "character",
        "giantess": "character",
        "cyborg": "character",
        "jiangshi": "character",
        "superhero": "character",
        "seraph": "character",
        "foreskin": "body",
        "huge_ahoge": "body",
        "extra_arms": "body",
        "topknot": "body",
        "bruise": "body",
        "ribs": "body",
        "paintbrush": "background",
        "frog": "background",
        "vines": "background",
        "house": "background",
        "doughnut": "background",
        "monitor": "background",
        "chalkboard": "background",
        "elevator": "background",
        "digital_media_player": "background",
        "cookie": "background",
        "eighth_note": "background",
        "pulled_by_self": "action",
        "kicking": "action",
        "peeing": "action",
        "69": "action",
        "deepthroat": "action",
        "orgy": "action",
        "murder": "action",
        "after_fellatio": "action",
        "prone_bone": "action",
        "strangling": "action",
        "asphyxiation": "action",
        "foot_worship": "action",
        "incest": "action",
        "humiliation": "action",
        "public_use": "action",
        "defloration": "action",
        "suggestive_fluid": "body",
        "median_furrow": "body",
        "obese": "body",
        "material_growth": "body",
        "long_tongue": "expression",
        "squeans": "expression",
        "shower_head": "background",
        "gym": "background",
        "rubber_duck": "background",
        "bulletin_board": "background",
        "still_life": "style",
        "tally": "meta",
        "take_your_pick": "meta",
        "side-by-side": "meta",
        "trefoil": "meta",
        "handstand": "pose",
        "dorsiflexion": "pose",
        "choke_hold": "action",
        "lamia": "character",
        "kyuubi": "character",
        "wedgie": "outfit",
        "zenra": "outfit",
        "nudist": "outfit",
        "too_many": "meta",
        "company_name": "meta",
        "content_rating": "meta",
        "roman_numeral": "meta",
        "square_4koma": "meta",
        "partially_colored": "style",
        "negative_space": "style",
        "high_contrast": "style",
        "rotational_symmetry": "style",
        "film_grain": "style",
    }
    for tag, cat in expected.items():
        assert categorize_tag(tag) == cat, f"{tag} -> {categorize_tag(tag)} (expected {cat})"


def test_pose_v_rule_does_not_overmatch_clothing_necklines():
    assert categorize_tag("v-neck") != "pose"


# v3.4.0 regression guard for the v3.3.3/v3.3.4 categorize_tag reorder bug:
# generic object nouns in BACKGROUND_DETAIL_TOKENS / BACKGROUND_OBJECT_KEYWORDS
# (tank, pencil, key, shell, egg, moon, winter, summer, frog, cherry, ...)
# must not steal garment/action/body tags from their categories.
def test_generic_object_nouns_do_not_steal_outfit_tags():
    expected_outfit = [
        "tank_top", "pencil_skirt", "key_necklace", "shell_bikini",
        "winter_coat", "summer_uniform", "moon_print", "cherry_blossom_print",
        "winter_clothes",
    ]
    for tag in expected_outfit:
        assert categorize_tag(tag) == "outfit", f"{tag} -> {categorize_tag(tag)} (expected outfit)"


def test_generic_object_nouns_do_not_steal_action_and_body_tags():
    assert categorize_tag("holding_egg") == "action"
    assert categorize_tag("egg_hair_ornament") == "body"
    assert categorize_tag("frog_hair_ornament") == "body"


def test_genuine_background_tags_stay_background():
    """The outfit/body/action precedence fix must not overcorrect: genuine
    scenery/object tags keep their background classification."""
    expected_background = [
        # exact scenery/object tags
        "house", "indoors", "outdoors", "cityscape", "tank", "winter",
        "summer", "egg", "pencil", "key", "shell", "moon",
        # suffix / token / keyword rules
        "forest_background", "night_sky", "wooden_floor", "full_moon",
        # "bra" in OUTFIT_KEYWORDS must not veto "branch"/"branches"
        "branch", "branches", "tree", "scenery",
    ]
    for tag in expected_background:
        assert categorize_tag(tag) == "background", f"{tag} -> {categorize_tag(tag)} (expected background)"


def test_shot_suffix_rule_only_matches_underscore_shot():
    """endswith("shot") misrouted screenshots into "angle" (v3.3.4)."""
    assert categorize_tag("cowboy_shot") == "angle"
    assert categorize_tag("wide_shot") == "angle"
    assert categorize_tag("pantyshot") == "angle"
    assert categorize_tag("anime_screenshot") == "meta"
    assert categorize_tag("screenshot") == "meta"
    assert categorize_tag("game_screenshot") == "meta"


def test_all_local_tagger_csv_tags_are_categorized():
    repo_root = Path(__file__).resolve().parents[2]
    csv_paths = []
    for root in [
        repo_root / "data" / "models" / "wd14-tagger",
        repo_root / "models" / "wd14-tagger",
        repo_root / "data" / "models" / "oppai-oracle",
    ]:
        if root.exists():
            csv_paths.extend(root.rglob("selected_tags.csv"))
    csv_paths = sorted(set(csv_paths))
    if not csv_paths:
        pytest.skip("No local tagger selected_tags.csv files are available")

    unknown = []
    for csv_path in csv_paths:
        with csv_path.open("r", encoding="utf-8-sig") as handle:
            for row in csv.DictReader(handle):
                tag = (row.get("name") or "").strip()
                if tag and categorize_tag(tag) == "unknown":
                    unknown.append(f"{csv_path.parent.name}:{tag}")

    assert unknown == []


def test_made_up_tags_still_fall_back_to_unknown():
    assert categorize_tag("zzz_made_up_tag") == "unknown"


def test_every_result_is_a_known_category():
    sample = [
        "masterpiece", "1girl", "blue_eyes", "school_uniform", "standing",
        "looking_at_viewer", "from_above", "holding_cup", "outdoors", "watercolor",
        "rating:safe", "score_9", "zzz_made_up_tag",
    ]
    for tag in sample:
        assert categorize_tag(tag) in CATEGORIES


# Prompt tags arrive with A1111/NovelAI emphasis still on them. Before this,
# "(masterpiece:1.2)", "((smile))" and "(1girl:1.3)" all fell to "unknown",
# so the reader's "tags by category" view filed most weighted tags nowhere.
@pytest.mark.parametrize(
    "weighted, plain",
    [
        ("(masterpiece:1.2)", "masterpiece"),
        ("((masterpiece))", "masterpiece"),
        ("[masterpiece]", "masterpiece"),
        ("{{masterpiece}}", "masterpiece"),
        ("(smile:1.1)", "smile"),
        ("(1girl:1.3)", "1girl"),
        ("( standing : 0.8 )", "standing"),
        ("((best quality:1.2))", "best quality"),
        ("1.2::best quality::", "best quality"),
        ("-1::smile ::", "smile"),
        ("(artist:foo:1.2)", "artist:foo"),
        ("(smile:.5)", "smile"),
    ],
)
def test_prompt_emphasis_does_not_change_the_category(weighted, plain):
    assert categorize_tag(weighted) == categorize_tag(plain)
    assert categorize_tag(weighted) != "unknown"


def test_a_thing_is_no_style_for_letters_or_a_word_in_its_name():
    # "restaurant" holds "aura", "rice" holds "ice", and a light bulb is no light.
    things = ["restaurant", "rice_paddy", "transparent_umbrella", "light_bulb", "traffic_light", "ice_cube", "dark_clouds"]
    assert {tag: categorize_tag(tag) for tag in things} == dict.fromkeys(things, "background")
    looks = ["glowing", "light_particles", "light_rays", "dark", "shiny", "sparkle", "colored_smoke", "aura", "blue_theme"]
    assert {tag: categorize_tag(tag) for tag in looks} == dict.fromkeys(looks, "style")


def test_brackets_that_belong_to_the_tag_are_kept():
    # Only a bracket pair that wraps the WHOLE tag is emphasis.
    assert strip_prompt_emphasis("(o)_(o)") == "(o)_(o)"
    assert strip_prompt_emphasis(":)") == ":)"
    # A1111 escapes literal parentheses; the booru tag has plain ones.
    assert strip_prompt_emphasis("hatsune miku \\(cosplay\\)") == "hatsune miku (cosplay)"
    assert strip_prompt_emphasis("(saber \\(fate\\):1.1)") == "saber (fate)"
    # A colon suffix outside emphasis brackets is part of the tag.
    assert strip_prompt_emphasis("score:8") == "score:8"
    # A real tag with one literal backslash is not an A1111 escape pair.
    assert strip_prompt_emphasis("\\(^o^)/") == "\\(^o^)/"
