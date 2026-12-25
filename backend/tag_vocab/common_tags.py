"""The most used tags whose name misleads the patterns of categorize_tag.

Data-only module; import via the tag_rules facade, not from here.

"sweater" holds "sweat", "colored_inner_hair" holds "colored": read by their
parts, such tags land among the expressions or the styles. The 2,600 most used
general tags of Danbooru were read through one by one (2026-12) and the wrong
ones are written here; categorize_tag asks this table before any pattern.
"""

from typing import Dict

_BY_CATEGORY = {
    "outfit": """
        mouth_mask wet_clothes wet_shirt heart_earrings heart_brooch heart_cutout heart_pasties headscarf glasses
        sunglasses fur_trim fur_collar buttons playboy_bunny breastplate tassel toeless_legwear toeless_footwear
        slippers breast_pocket crotch_seam double-breasted unbuttoned partially_unbuttoned cleavage_cutout navel_cutout
        tassel_earrings chest_harness chest_sarashi chest_jewel strap_slip fake_animal_ears fake_tail fake_horns
        witch_hat animal_hat animal_collar gothic_lolita male_underwear male_swimwear mecha_pilot_suit bloomers
        white_bloomers office_lady headphones animal_ear_headphones earphones clothes_writing meme_attire tunic dougi
        kariginu lapels lanyard shackles spikes pelvic_curtain dog_tags criss-cross_halter camouflage leaf_hair_ornament
        crescent_hair_ornament crescent_hat_ornament eyewear_on_head goggles_on_head mask_on_head bandaid_on_leg bodice
        black_bloomers pink_bloomers blue_bloomers red_bloomers alternate_hair_ornament official_alternate_hair_ornament
    """,
    "body": """
        fang mole_under_mouth tsurime tareme one-eyed animal_ear_fluff dark-skinned_female dark-skinned_male
        alternate_hairstyle official_alternate_hairstyle biceps single_braid side_braid side_braids crown_braid
        braided_bun half_up_braid low_twin_braids long_braid single_sidelock nail_polish one-piece_tan shoulder_blades
        floating_hair crossed_bangs whiskers linea_alba single_wing prosthesis pregnant knees dirty eyeball
        steaming_body animal_hands
    """,
    "expression": """
        clenched_teeth shaded_face raised_eyebrows light_frown shy glaring rolling_eyes tearing_up blinking puff_of_air
    """,
    "pose": """
        hand_between_legs hand_in_pocket hands_in_pockets feet_up tiptoes m_legs pigeon-toed face-to-face
        covering_breasts covering_crotch covering_privates covering_own_mouth hand_to_own_mouth finger_to_mouth
        finger_frame heart_hands lap_pillow invisible_chair arm_support split w doggystyle sandwiched
    """,
    "action": """
        adjusting_hair tying_hair holding_own_hair adjusting_eyewear adjusting_headwear mouth_hold food_in_mouth
        cum_in_mouth fingering vibrator restrained male_penetrated double_penetration assault_rifle music punching
        recording trigger_discipline bow_(music) antique_firearm firelock
    """,
    "angle": """
        cropped_legs feet_out_of_frame out_of_frame foot_out_of_frame head_out_of_frame
    """,
    "background": """
        heart heart_of_string butterfly blue_butterfly grass lollipop glass wine_glass clipboard stuffed_animal bowl
        swim_ring shoulder_bag suitcase syringe rainbow string military_vehicle under_covers fire ice smoke fireworks
        picture_frame empty_picture_frame rice explosion drinking_glass drinking_straw drink drink_can phone bathtub
        cigarette poolside evening bamboo tape pillar orb vase laptop meat yin_yang splashing handheld_game_console
        whistle torpedo hitodama diamond_(shape) restaurant rice_paddy industrial industrial_pipe smokestack campfire
        bonfire aerial_fireworks sparkler glowstick fireflies firefly lattice iceberg firewood dice price_tag chalice
        duster feather_duster fire_extinguisher ice_cube light_bulb hanging_light traffic_light string_of_light_bulbs
        ring_light omurice curry_rice fried_rice juice orange_juice orange_slice lime_slice kiwi_slice pizza_slice
        pie_slice rice_cooker space_station
    """,
    "style": """
        blurry blurry_foreground speed_lines notice_lines fantasy
    """,
    "meta": """
        border white_border black_border outside_border zoom_layer chibi_inset copyright_notice collage letterboxed
        transparent valentine anniversary one-hour_drawing_challenge mosaic_censoring convenient_censoring
        pointless_censoring out-of-frame_censoring heart_censor hair_censor sample_watermark weibo_watermark
        transparent_censoring colored_speech_bubble spoken_question_mark spoken_exclamation_mark spoken_musical_note
        cross-section ranguage expressions
    """,
    "character": """
        kemonomimi_mode personification animification animalization humanization interspecies mermaid kitsune
        abyssal_ship bride inkling octoling miqo'te old firefighter magician
    """,
}

COMMON_TAG_CATEGORIES: Dict[str, str] = {
    tag: category for category, tags in _BY_CATEGORY.items() for tag in tags.split()
}

# Where a picture plays, among the many things of the category "background":
# a random background is one of these (or any "..._background"), not a beer.
SCENE_TAGS = frozenset(
    """
    outdoors indoors day night twilight evening sky blue_sky cloud clouds cloudy_sky night_sky starry_sky red_sky
    orange_sky gradient_sky moon full_moon crescent_moon red_moon sun sunset sunrise sunlight sunbeam dappled_sunlight
    moonlight horizon mountainous_horizon rain snow snowing storm fog wind winter summer spring_(season)
    autumn_leaves falling_petals cherry_blossoms scenery nature landscape space planet city cityscape town village
    skyscraper building architecture east_asian_architecture street road alley crosswalk bridge rooftop balcony
    veranda stairs railing power_lines utility_pole lamppost chain-link_fence brick_wall tile_wall tile_floor
    checkered_floor wooden_floor wooden_wall sliding_doors tatami curtains window bookshelf house room bedroom
    bathroom kitchen living_room classroom school school_desk chalkboard hallway library office cafe restaurant bar
    shop stage arena gym locker_room train_interior car_interior train_station cockpit church temple shrine torii
    castle dungeon cave ruins graveyard garden park field flower_field grass forest bamboo_forest tree bare_tree
    palm_tree mountain desert sand beach ocean sea shore lake river waterfall pond pool poolside hot_spring onsen
    underwater festival cyberpunk steampunk sci-fi
    """.split()
)

# What Prompt Lab offers before the library has words of its own, the most used first.
STARTER_BACKGROUNDS = tuple(
    """
    simple_background white_background outdoors indoors sky day night cloudy_sky sunset starry_sky beach ocean forest
    city street classroom bedroom kitchen garden park cherry_blossoms flower_field mountain river waterfall rain snow
    castle ruins shrine library rooftop train_interior cityscape underwater gradient_background
    """.split()
)
STARTER_BODY = tuple(
    """
    long_hair short_hair medium_hair very_long_hair twintails ponytail braid bob_cut blunt_bangs ahoge black_hair
    blonde_hair brown_hair silver_hair white_hair pink_hair blue_hair red_hair purple_hair green_hair blue_eyes
    red_eyes green_eyes brown_eyes purple_eyes yellow_eyes animal_ears cat_ears fox_ears pointy_ears horns wings halo
    tail dark_skin freckles
    """.split()
)
STARTER_STYLES = tuple(
    """
    monochrome greyscale sketch lineart flat_color chibi realistic photorealistic 3d pixel_art watercolor oil_painting
    cel_shading traditional_media ukiyo-e art_nouveau retro depth_of_field bokeh motion_blur lens_flare film_grain
    limited_palette high_contrast cinematic_lighting soft_lighting dramatic_lighting
    """.split()
)
