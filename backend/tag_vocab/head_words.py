"""What a tag names stands in its last word: a "fur_hat" is a hat, a "stained_glass" a glass.

Data-only module; import via the tag_rules facade, not from here.

The patterns of categorize_tag look for a word anywhere in a tag, so "fur_hat"
was a part of the body and "wet_dress" an expression. For the words below the
last one decides (a plural counts as well), unless the tag tells what happens or
where ("holding_cup", "blood_on_knife") or is about hair or skin ("hair_ribbon").
Things have no kind of their own: they stand with the background.
"""

from typing import Dict, Optional

_BY_CATEGORY = {
    "outfit": """
        adidas aiguillette amulet ankle_wrap anklet ao_dai apron arm_wrap armband armlet armor ascot badge ball_gown
        bandolier bathrobe beanie belt beret bib bicorne bikini blindfold bloomers blouse boa bodice bodysuit bonnet
        boobplate boot boots bowtie boxers bra bracelet breastplate briefs brooch buckle buruma bustier camisole cape
        capelet cardigan cassock chainmail chaps chemise choker circlet cloak clothes clothing coat coif collar corset
        cosplay_costume costume crocs crown cuffs cuirass cummerbund cutout deerstalker diadem diaper dirndl dress
        dudou earbuds earclip earmuffs earpiece earring earrings enpera epaulettes eyepatch eyewear fedora flip-flops
        footwear fundoshi furisode garter gauntlets geta glasses glove gloves goggles gorget gown gusset hagoromo
        hairband hairpods hakama halterneck hanbok hand_wraps haori happi harness hat headband headdress headgear
        headpiece headset headwear helm helmet high-waist high_tops hood hoodie jacket jeans jersey jetpack jewelry
        jingasa jirai_kei jockstrap kanzashi kappougi kepi kesa kimono kneehighs kogal_outfit kote kurokote kusazuri
        lapels leg_wrap legband leggings legwear leotard lingerie loafers loincloth loungewear maebari medal
        micro_bikini miniskirt mitre mittens monocle neckerchief necklace neckline necktie neckwear negligee nightgown
        obi okobo onesie outfit overalls overcoat pajamas panties pants pantyhose pantylines parka pauldrons
        pelvic_curtain pendant petticoat pinafore pince-nez plackart pocket poncho pumps raincoat respirator robe
        romper sandals sarashi sarong sash scabbard scarf shawl shirt shoes shorts shrug singlet skates skirt skirts
        sleepwear sleeves slipper slippers sneakers snorkel sock socks sode spandex stole streetwear suit sukajan
        sunglasses suspenders sweatband sweater sweatpants swimsuit swimsuits swimwear t-shirt tabard tabi tailcoat
        tam_o'_shanter tangzhuang tankini thighhighs thong tiara tie toga tracksuit tricorne trousers trunks tunic
        turban turtleneck uchikake undershirt underwear uniform uniforms unitard ushanka v-fin veil vest visor
        waistcoat warmer wetsuit wig wrist_wrap wristband yugake yukata zettai_ryouiki zipper zouri
    """,
    "action": """
        anilingus archery attack bayonet blowing_bubbles bokken bondage bullying buttjob chasing chewing clapping
        cleaning climbing corruption cuddling dragging dreaming duel exercising fellatio finger_on_trigger fishing
        fleeing flexing footjob frottage full_nelson fusion gaping glomp grab grinding gymnastics halberd handjob
        hiding hitting humping hypnosis impregnation incoming_attack irrumatio katana kick kunai lance launcher
        lightsaber mace massage masturbation mating_press mind_control missile molestation muzzle naginata netorare
        ootachi paizuri pet_play petplay petting pinching pointing_at_another pointing_at_self poking prone_bone
        protecting public_nudity punch pushing rapier revolver rub screaming shinai shopping shuriken sickle sigh
        smack smelling sneezing soccer spanked spanking spilling spitroast spitting sucking taking_picture
        talking_on_phone tantou thinking throwing tickling tonfa transformation tribadism trident twincest vore
        voyeurism wakizashi washing weightlifting whip wrestling
    """,
    "pose": """
        \\m/ \\n/ \\o/ arm_rest beckoning crawling curtsey facepalm fallen_down hammock_sitting hand_rest handstand
        hanging head_back hunched_over leg_lock midair middle_finger on_lap pinky_out raised_fist salute shushing
        steepled_fingers stepped_on straddle turning_head twitching two-handed waking_up
    """,
    "expression": """
        akanbe aroused blank_stare come_hither crazy determined disgust excited exhausted flustered grimace jealous
        pain sanpaku scowl squinting turn_pale unamused unconscious worried
    """,
    "angle": """
        perspective sideways
    """,
    "background": """
        air_conditioner aircraft airship alcohol ammunition amplifier anchor antenna apartment apple aquarium arch
        armchair arrow aurora autumn bag baguette ball balloon bamboo banana banknote banner baozi barrel basket
        basketball bathtub beach beachball bear bed bee beer beetle bell bench bento berry bicycle binoculars bird
        blackboard blanket blueberry boar boat bomb bone book bookmark bookshelf bottle bouquet bowl box branch bread
        brick bridge briefcase broccoli broom bubbles bucket building bullet burger bus_stop butter butterfly cabinet
        cable cactus cafe cage cake camcorder camellia camera can candle candlestand candy cane canister car card
        carpet carrot cart carton casino cassette castle cat cauldron chair chalice chalk champagne chandelier cheese
        cherry chess_piece chessboard chick chicken chinese_knot chips chocolate chopsticks chrysanthemum church cigar
        city cliff clipboard clock cloud clover club_(shape) cocktail coconut coffee coffin coin cola column comb
        compass computer concert console constellation controller convenience_store cookie coral corn cow crab crane
        crate crayon cream crepe croissant crow crowbar crumbs crystal cube cucumber cup cupcake curry curtain
        curtains cushion d-pad daisy dandelion dango danmaku debris deer desert desk dessert dice dinosaur dock dog
        doily doll dolphin door doorway doughnut dove dragonfly drawer drawers drink drone drum drum_set drumsticks
        duck duckling dumbbell dumpling dusk eagle earphones earth easel eclipse egg eggplant elephant ema embers
        envelope eraser faucet fence fern festival figure fire firearm fireplace fireworks fish flag flashlight flask
        flower fluorescent_lamp flute fog foliage food fork fountain fox fries frog fruit furniture galaxy game
        gamepad gate gem gift glass globe goat gohei goldfish gourd graffiti grape grapes grass grave graveyard
        grenade guitar hair_brush hair_dryer hallway hamster handheld_game_console harp hedgehog helicopter hexagon
        hibiscus hill holly honey hook horse hose hospital hourglass house hydrangea ice ink iphone island ivy jar
        jellyfish jug jungle kettle key keyboard keychain keyhole kitchen koi kotatsu ladder ladle lake lamp lamppost
        lantern laptop laundry lava leaf leaves lemon letter lettuce lifebuoy lightbulb lighter lily lily_pad lion
        lizard lock locker log lollipop lotion lotus luggage macaron magatama magazine mahjong makizushi mansion map
        marker marshmallow mast mat meat megaphone melon microphone milk milky_way mirror mochi monitor monkey moon
        mop morning morning_glory moss moth motorcycle mountain mousepad mug mushroom napkin nebula necktie_rack
        needle neon_lights net newspaper noodles noose notebook octopus office omelet onigiri onion orange orb origami
        otter oven overcast owl paddle padlock pagoda paint painting pan panda paper parasol party_popper pasta pastry
        path pavement peach pen pencil penguin phone phonograph photo piano picnic pie pier pig pigeon pill pillar
        pillow pillows pinwheel pizza plant plate platter plushie pocky poker_chip pole pond popcorn porch poster pot
        potato potion pudding puddle pumpkin puppet puppy quill rabbit raccoon racecar racket radio radish railing
        railroad rainbow ramen refrigerator reindeer restaurant ribbon_trail river road rocket roof rope_bridge rose
        rubble rug ruins ruler sack saddle salad sandwich satchel sauce saucer sauna sausage saw saxophone scissors
        scooter screen screwdriver scroll seagull seashell seaweed shards shark sheep shelf shell shide ship shop
        shovel shrimp shrine sign sink skateboard sketchbook skewer skull skyline skyscraper snail snake snowflake
        snowman soap soda sofa soup spacecraft spaceship spaghetti sparrow spatula speaker spider spider_web sponge
        spoon spotlight squid squirrel stadium stage_lights stairs statue steak steering_wheel stethoscope stick
        sticker stone stool stopwatch storefront stove strawberry streamers street streetlight stylus suitcase sun
        sunflower surfboard sushi swing syringe table tablet taiyaki tank tanuki tea teacup teapot telephone telescope
        television temple tempura tent test_tube thermometer thorns thread throne ticket tiger tissue toast toilet
        tomato tombstone toothbrush torch towel tower town toy traffic_cone train trash_can tray treasure_chest tree
        triforce trophy truck trumpet tube tulip turnip turtle uchiwa umbrella vase vegetable vehicle veranda vial
        vines violin wagon wall warship watch_tower watercraft waterfall watermelon waves whale wheat wheel wheelchair
        whisk whiteboard windmill window wine wire wisteria wolf wood workbench wreath wrench yarn zabuton
    """,
    "body": """
        aegyo_sal beak bodypaint buzz_cut cervix circumcision cowlick cuts digitigrade eyebrow_cut gills hairy
        hikimayu hip_bones hooves inverted_bob long_labia mechanical_hands nape nostrils notched_ear obliques ovum
        palms pawpads perineum pompadour prosthetic_arm prosthetic_leg qingdai_guanmao scratches sidecut sidelocks
        sidepec single_mechanical_arm snout spine talons thick_arms tusks urethra uterus uvula winged_arms
    """,
    "character": """
        albino alien amputee arachne astronaut audience baby bartender butler centaur chef chimera clone clown cousins
        cyclops dancer detective dominatrix dwarf elezen father_and_son gerudo ghost goblin harem harpy
        husband_and_wife jester kaiju knight kogal lalafell minotaur mummy orc pervert pilot pirate priest princess
        samurai soldier stripper taur tengu unicorn valkyrie viera waiter wife_and_wife wizard yandere zombie zora
    """,
    "style": """
        caustics chromatic colorful crt diffraction_spikes faux_traditional_media glitch isometric muzzle_flash
        nihonga paint_splatter painterly pastel_colors pixelated screentones sepia sidelighting surreal vignetting
    """,
    "meta": """
        april_fools barcode before_and_after bilingual circle_cut commissioner_name countdown credits cursive easter
        evolutionary_line flashback furigana good_end group_name holographic_interface how_to imagining
        left-to-right_manga lineup lyrics menu narration nengajou numbered pixiv_id prototype_design pun qr_code
        real_life_insert redesign scene_reference song_name stats subtitled tanabata tegaki timestamp title
        trick_or_treat turnaround typo user_interface variations
    """,
    "quality": """
        artistic_error bad_feet bad_hands bad_perspective bad_proportions extra_faces fewer_digits
    """,
}

HEAD_WORDS: Dict[str, str] = {word: category for category, words in _BY_CATEGORY.items() for word in words.split()}

# With one of these the tag tells what happens, where something is, or what belongs to the body.
_NOT_A_THING = frozenset(
    """
    on in under over through between behind above below out with without to of at from around by onto into against across
    for as and no removed implied after imminent
    adjusting aiming biting blowing breathing carrying casting covering drinking eating feeding fighting giving grabbing holding
    hugging incoming kissing licking lifting looking opening peeking picking playing pointing pouring pulling
    putting reaching reading removing riding sharing sitting spreading standing taking touching tying undoing unzipping untying wearing
    wielding wiping imagining
    anal ass bangs breast breasts chest_hair clitoral crotch cum ear ears eye eyelid eyes hair horn navel nipple nipples penis pubic pussy skin
    spoken stomach tail tongue vaginal wing
    blush dress footwear hat head naked neck pov shoulder skirt suspenders waist
    animal bow character finger theme motif symbol connection
    """.split()
)


def category_of_head(tag: str) -> Optional[str]:
    """The kind of what the tag names, or None when its last word does not say."""
    if tag in HEAD_WORDS:
        return HEAD_WORDS[tag]
    front, _, head = tag.rpartition("_")
    if "(" in tag or _NOT_A_THING.intersection(front.split("_")):
        return None
    return HEAD_WORDS.get(head) or (HEAD_WORDS.get(head[:-1]) if head.endswith("s") else None)
