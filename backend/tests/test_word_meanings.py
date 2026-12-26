"""What a typed word may mean, and how a run without spaces is cut into names."""

from __future__ import annotations

import pytest

from services import everyday_names, tag_suggest_service, word_meanings
from services.everyday_names import EverydayNames


@pytest.fixture
def small_lists(monkeypatch):
    """Two everyday tags and a small table instead of the bundled files."""
    everyday = {
        "umbrella": EverydayNames("伞", ("雨伞",), ("傘",), ("parasol",)),
        "rain": EverydayNames("下雨", ("雨",), (), ("rainy",)),
    }
    table = [
        ("女孩,少女", "1girl", 900, 0),
        ("伞,雨伞,傘", "umbrella", 500, 0),
        ("红色雨伞", "red_umbrella", 300, 0),
        ("下雨,雨", "rain", 200, 0),
        ("的", "possessive", 1, 0),
    ]
    monkeypatch.setattr(everyday_names, "rows", lambda: everyday)
    monkeypatch.setattr(tag_suggest_service, "_ensure_loaded", lambda: None)
    monkeypatch.setattr(tag_suggest_service, "_ZH_BLOBS", table)
    monkeypatch.setattr(tag_suggest_service, "_ZH_IS_OWN", False)
    monkeypatch.setattr(tag_suggest_service, "_VOCAB", [])


def test_the_name_of_a_tag_is_surer_than_another_word_for_it(small_lists):
    assert word_meanings.exact("伞") == {"umbrella": 1.0}
    assert word_meanings.exact("雨傘") == {"umbrella": 0.95}
    assert word_meanings.exact("女孩") == {"1girl": 0.8}
    assert word_meanings.exact("红伞") == {}


def test_a_name_in_the_users_own_file_is_as_sure_as_can_be(small_lists, monkeypatch):
    monkeypatch.setattr(tag_suggest_service, "_ZH_IS_OWN", True)
    monkeypatch.setattr(word_meanings, "_INDEX", None)

    assert word_meanings.exact("女孩") == {"1girl": 1.0}


def test_a_word_only_partly_known_still_points_somewhere(small_lists):
    # 雨伞 is two of the three characters of 大雨伞.
    known = pytest.approx(0.95 * (0.55 * 2 / 3 + 0.15))
    assert word_meanings.partly("大雨伞") == {"umbrella": known}
    # 红色雨伞 ends with 色雨伞, but only the large table has it, whose longer names say
    # more than the word: 巨乳小学生 for 学生.
    assert word_meanings.partly("色雨伞") == {"umbrella": known}
    # What a name is about stands at its end: 红色雨伞 says nothing about 色雨.
    assert word_meanings.partly("色雨") == {}
    assert word_meanings.partly("伞") == {}


def test_a_run_without_spaces_is_cut_into_the_longest_names(small_lists):
    name, rest = word_meanings.NAME, word_meanings.REST
    assert word_meanings.cut("下雨撑着红色雨伞的少女") == [
        ("下雨", name),
        ("撑着", rest),
        ("红色雨伞", name),
        ("的", rest),
        ("少女", name),
    ]
    # One character counts only when it is an everyday word: 雨 is, 的 is not.
    assert word_meanings.cut("雨中的她") == [("雨", name), ("中的她", rest)]
    assert word_meanings.cut("完全不认识") == [("完全不认识", rest)]
    assert word_meanings.cut("") == []


def test_words_to_pass_over_are_cut_out_like_names(small_lists):
    pieces = word_meanings.cut("一张红色雨伞的图片", ("一张", "图片", "红色"))

    # 红色雨伞 is longer than the word to pass over that begins it.
    assert pieces == [
        ("一张", word_meanings.SKIPPED),
        ("红色雨伞", word_meanings.NAME),
        ("的", word_meanings.REST),
        ("图片", word_meanings.SKIPPED),
    ]


def test_a_cut_never_goes_through_a_latin_word(small_lists, monkeypatch):
    table = [("SF", "science_fiction", 9, 0), ("Q版", "chibi", 9, 0)]
    monkeypatch.setattr(tag_suggest_service, "_ZH_BLOBS", table)
    name, rest = word_meanings.NAME, word_meanings.REST

    assert word_meanings.cut("NSFW除外") == [("nsfw除外", rest)]
    assert word_meanings.cut("Q版的她") == [("q版", name), ("的她", rest)]


def test_the_cut_leaves_as_little_over_as_it_can(small_lists, monkeypatch):
    table = [("耳环", "earrings", 9, 0), ("项链", "necklace", 9, 0)]
    table += [("环项链", "choker", 9, 0), ("无眼", "no_eyes", 9, 0)]
    table += [("眼镜", "glasses", 9, 0)]
    monkeypatch.setattr(tag_suggest_service, "_ZH_BLOBS", table)
    name, skipped = word_meanings.NAME, word_meanings.SKIPPED

    # Not 环项链 with 耳 left over.
    assert word_meanings.cut("耳环项链") == [("耳环", name), ("项链", name)]
    # The word at the end is the one that is cut right: not 无眼 and 镜.
    assert word_meanings.cut("无眼镜", ("无",)) == [("无", skipped), ("眼镜", name)]


@pytest.fixture
def coloured_lists(small_lists, monkeypatch):
    """Things that also have tags of their own in a colour."""
    everyday = {
        "hairband": EverydayNames("发箍", (), ("カチューシャ",), ()),
        "pantyhose": EverydayNames("丝袜", (), ("タイツ",), ()),
        "umbrella": EverydayNames("伞", (), (), ()),
        "skin": EverydayNames("皮肤", (), (), ()),
    }
    tags = "red_hairband red_pantyhose pink_pantyhose striped_umbrella blue_skin"
    vocabulary = [(tag, 900, 0, "") for tag in (*everyday, *tags.split())]
    monkeypatch.setattr(everyday_names, "rows", lambda: everyday)
    monkeypatch.setattr(tag_suggest_service, "_VOCAB", vocabulary)


def test_a_colour_and_a_thing_are_one_name(coloured_lists):
    for typed in ("红色的发箍", "红发箍", "红色发箍", "大红色发箍"[1:]):
        assert word_meanings.exact(typed) == {"red_hairband": 1.0}
    assert word_meanings.exact("赤いカチューシャ") == {"red_hairband": 0.95}
    assert word_meanings.exact("蓝色的皮肤") == {"blue_skin": 1.0}
    # No tag for it: the colour and the thing are two words.
    assert word_meanings.exact("紫色的发箍") == {}
    assert not word_meanings.knows("紫色的发箍")
    assert word_meanings.knows("红色的发箍")


@pytest.fixture
def worn_lists(small_lists, monkeypatch):
    """Things that are worn, and hair: only some have tags of their own in a colour."""
    everyday = {
        "clothes": EverydayNames("衣服", ("服装",), ("服",), ("outfit",)),
        "dress": EverydayNames("连衣裙", (), (), ()),
        "black_shirt": EverydayNames("黑色上衣", (), ("黒い服",), ()),
        "twintails": EverydayNames("双马尾", (), ("ツインテール",), ()),
        "high_heels": EverydayNames("高跟鞋", (), (), ()),
        "wedding_dress": EverydayNames("婚纱", (), (), ()),
        "necklace": EverydayNames("项链", (), (), ()),
        "robot": EverydayNames("机器人", (), (), ("android",)),
        "mechanical_hands": EverydayNames("机械手", ("机器人",), (), ("robot",)),
        "body_hair": EverydayNames("体毛", (), (), ()),
        "hair_between_eyes": EverydayNames("眼间头发", (), (), ()),
    }
    tags = (
        "red_dress red_jacket red_eyes red_hair red_footwear red_hands "
        "black_dress black_shirt"
    )
    vocabulary = [(tag, 900, 0, "") for tag in (*everyday, *tags.split())]
    monkeypatch.setattr(everyday_names, "rows", lambda: everyday)
    monkeypatch.setattr(tag_suggest_service, "_VOCAB", vocabulary)


def test_clothes_in_a_colour_are_every_piece_of_them_in_it(worn_lists):
    red = {"red_dress": 1.0, "red_jacket": 1.0}

    for typed in ("红色衣服", "红色的衣服", "红衣服", "红衣"):
        assert word_meanings.exact(typed) == red, typed
    assert word_meanings.english("red clothes") == red
    assert word_meanings.english("red outfit") == red
    # Also where one piece is called so by itself.
    assert set(word_meanings.exact("黒い服")) == {"black_shirt", "black_dress"}
    several = ("红色衣服", "红衣", "黒い服", "红色连衣裙", "衣服", "双马尾")
    assert [w for w in several if word_meanings.is_several_pieces(w)] == [
        "红色衣服",
        "红衣",
        "黒い服",
    ]
    # Nothing is worn in that colour: the colour and the clothes are two words.
    assert word_meanings.exact("绿色衣服") == {}


@pytest.mark.parametrize(
    ("colour", "thing", "looked_for"),
    [
        ("红色", "双马尾", "红色头发"),
        ("赤い", "ツインテール", "赤い头发"),
        ("红色", "高跟鞋", "红色鞋子"),
        ("红色", "婚纱", "红色连衣裙"),
        ("red", "twintails", "red hair"),
        ("red", "high heels", "red footwear"),
        # Nothing of its kind has a colour, or not this one.
        ("红色", "项链", ""),
        ("绿色", "双马尾", ""),
        ("green", "twintails", ""),
        # Only what the thing is, not what else goes by its name, and hair of the head only.
        ("红色", "机器人", ""),
        ("red", "robot", ""),
        ("红色", "体毛", ""),
        ("red", "body hair", ""),
        ("红色", "眼间头发", ""),
    ],
)
def test_the_colour_of_a_thing_without_coloured_tags_is_that_of_its_kind(
    worn_lists, colour, thing, looked_for
):
    assert word_meanings.of_its_kind(colour, thing) == looked_for


def test_a_colour_belongs_to_the_thing_right_behind_it(coloured_lists):
    name, rest = word_meanings.NAME, word_meanings.REST

    # 粉红色 is one colour: not 粉 and 红色丝袜.
    assert word_meanings.cut("粉红色丝袜") == [("粉红色丝袜", name)]
    assert word_meanings.exact("粉红色丝袜") == {"pink_pantyhose": 1.0}
    assert word_meanings.cut("红色的发箍和伞") == [
        ("红色的发箍", name),
        ("和", rest),
        ("伞", name),
    ]
    assert word_meanings.cut("紫色的伞") == [
        ("紫色", name),
        ("的", rest),
        ("伞", name),
    ]


def test_a_colour_or_a_part_of_the_body_is_looked_for_in_english(small_lists):
    assert word_meanings.in_english("蓝色") == ("blue",)
    assert word_meanings.in_english("銀色") == ("silver", "grey", "white")
    assert word_meanings.in_english("双手") == ("hand",)
    assert word_meanings.in_english("雨伞") == ()


def test_a_japanese_verb_is_known_in_its_other_forms(small_lists, monkeypatch):
    everyday = {
        "closed_eyes": EverydayNames("闭眼", (), ("目を閉じる",), ()),
        "reading": EverydayNames("看书", (), ("読書する", "本を読んで"), ()),
        "swimming": EverydayNames("游泳", (), ("泳ぐ",), ()),
    }
    table = [(",".join(names.cjk), tag, 9, 0) for tag, names in everyday.items()]
    monkeypatch.setattr(everyday_names, "rows", lambda: everyday)
    monkeypatch.setattr(tag_suggest_service, "_ZH_BLOBS", table)

    for typed in ("目を閉じた", "目を閉じて", "目を閉じている", "目を閉じてる"):
        assert word_meanings.exact(typed) == {"closed_eyes": 0.95}
    for typed in ("本を読んだ", "本を読んでいる", "読書している"):
        assert word_meanings.exact(typed) == {"reading": 0.95}
    assert word_meanings.exact("泳いだ") == {"swimming": 0.95}
    assert word_meanings.exact("泳いて") == {}


def test_a_name_from_the_table_does_not_swallow_what_joins_two_words(
    small_lists, monkeypatch
):
    everyday = {
        "2people": EverydayNames("两人", (), (), ()),
        "cat": EverydayNames("猫", (), ("ねこ",), ()),
        "clothes": EverydayNames("衣服", (), (), ()),
    }
    table = [("人和", "harmony", 9, 0), ("着衣", "clothed_sex", 9, 0)]
    monkeypatch.setattr(everyday_names, "rows", lambda: everyday)
    monkeypatch.setattr(tag_suggest_service, "_ZH_BLOBS", table)
    name, rest = word_meanings.NAME, word_meanings.REST

    assert word_meanings.cut("两人和猫") == [("两人", name), ("和", rest), ("猫", name)]
    assert word_meanings.cut("穿着衣服") == [("穿着", rest), ("衣服", name)]
    # By itself it is what was typed.
    assert word_meanings.cut("着衣") == [("着衣", name)]


def test_a_name_that_says_a_whole_sentence_is_only_that_when_a_picture_has_it(
    small_lists, monkeypatch
):
    everyday = {
        "dress": EverydayNames("连衣裙", (), ("ドレス",), ()),
        "1girl": EverydayNames("女孩", (), ("女の子",), ()),
    }
    table = [("ドレスの女の子", "sakura_(game)", 9, 4), ("白子的女孩", "shiroko", 9, 4)]
    monkeypatch.setattr(everyday_names, "rows", lambda: everyday)
    monkeypatch.setattr(tag_suggest_service, "_ZH_BLOBS", table)
    name, rest = word_meanings.NAME, word_meanings.REST
    typed = "ドレスの女の子"

    def nobody_has_it(tag: str) -> bool:
        return tag != "sakura_(game)"

    assert word_meanings.cut(typed) == [(typed, name)]
    assert word_meanings.cut(typed, (), nobody_has_it) == [
        ("ドレス", name),
        ("の", rest),
        ("女の子", name),
    ]
    assert word_meanings.knows(typed)
    assert not word_meanings.knows(typed, nobody_has_it)
    # 白子 is no everyday word: the name cannot say anything else.
    assert word_meanings.knows("白子的女孩", lambda tag: False)


def test_faces_made_of_signs_are_tags(small_lists, monkeypatch):
    tags = (">_<", ":3", "...", "!?", "1girl", "^_^")
    vocabulary = [(tag, 900, 0, "") for tag in tags] + [("+_+", 900, 1, "")]
    monkeypatch.setattr(tag_suggest_service, "_VOCAB", vocabulary)

    assert [tag for tag in tags if word_meanings.is_sign(tag)] == [">_<", ":3", "^_^"]
    # An artist's name, and a sign that is no tag at all.
    assert not word_meanings.is_sign("+_+")
    assert not word_meanings.is_sign(">:)")


def test_the_words_around_a_japanese_no_are_a_title(small_lists, monkeypatch):
    vocabulary = [
        ("boku_no_hero_academia", 900, 3, "boku_no_hero_academia"),
        ("no_hat", 100, 0, "no_hat"),
    ]
    monkeypatch.setattr(tag_suggest_service, "_VOCAB", vocabulary)

    assert word_meanings.is_title(["boku", "no", "hero"])
    assert not word_meanings.is_title(["girl", "no", "hat"])


def test_english_words_are_compared_without_their_endings(small_lists):
    assert word_meanings.latin_words("Holding 2 Umbrellas") == ["hold", "2", "umbrella"]
    assert word_meanings.english("parasols") == {"umbrella": 0.9}
    assert word_meanings.english("cat") == {}


def test_one_word_in_another_form_is_not_the_same_name(small_lists, monkeypatch):
    everyday = {
        "giving": EverydayNames("递给", (), (), ("handing",)),
        "hand_focus": EverydayNames("手部特写", (), (), ("hands",)),
    }
    monkeypatch.setattr(everyday_names, "rows", lambda: everyday)

    assert word_meanings.english("handing") == {"giving": 0.9}
    assert word_meanings.english("hand") == {"hand_focus": 0.9}
    assert word_meanings.english("hands") == {"hand_focus": 0.9}


def test_the_apostrophe_and_what_follows_it_are_no_part_of_a_word(small_lists):
    assert word_meanings.latin_words("the bird's nest, it isn\u2019t") == [
        "the",
        "bird",
        "nest",
        "it",
        "isn",
    ]
    # Two parts of one name.
    assert word_meanings.latin_words("Kal'tsit") == ["kal", "tsit"]


def test_a_name_is_compared_without_a_the_and_her(small_lists):
    assert word_meanings.name_words("holding_another's_arm") == [
        "hold",
        "another",
        "arm",
    ]
    assert word_meanings.name_words("sit on a chair") == ["sit", "on", "chair"]
    assert word_meanings.name_words("The") == ["the"]


def test_only_a_word_that_is_a_tag_is_taken_in_its_own_form(small_lists, monkeypatch):
    vocabulary = [
        ("cross", 900, 0, ""),
        ("crossed_arms", 900, 0, ""),
        ("standing", 900, 0, ""),
        ("microphone_stand", 900, 0, ""),
    ]
    monkeypatch.setattr(tag_suggest_service, "_VOCAB", vocabulary)
    crosses, stands = ["cross", "crossed_arms"], ["standing", "microphone_stand"]

    assert word_meanings.in_this_form("cross", crosses) == ["cross"]
    assert word_meanings.in_this_form("crosses", crosses) == ["cross"]
    assert word_meanings.in_this_form("standing", stands) == ["standing"]
    # No tag is called "stands": it may be either.
    assert word_meanings.in_this_form("stands", stands) == stands
    # Better another form than nothing.
    assert word_meanings.in_this_form("cross", ["crossed_arms"]) == ["crossed_arms"]


def test_a_name_in_latin_letters_among_the_chinese_ones_is_found_too(
    small_lists, monkeypatch
):
    everyday = {"office_lady": EverydayNames("女职员", ("OL",), (), ())}
    monkeypatch.setattr(everyday_names, "rows", lambda: everyday)

    assert word_meanings.english("ol") == {"office_lady": 0.95}


def test_other_spellings_and_counted_tags_are_english_names_too(
    small_lists, monkeypatch
):
    vocabulary = [
        ("long_hair", 900, 0, "long_hair,lengthy_hair,/lh,长发"),
        ("some_artist", 50, 1, "some_artist,another name"),
    ]
    everyday = {"2girls": EverydayNames("两个女孩", (), (), ())}
    monkeypatch.setattr(tag_suggest_service, "_VOCAB", vocabulary)
    monkeypatch.setattr(everyday_names, "rows", lambda: everyday)

    assert word_meanings.english("lengthy hair") == {"long_hair": 0.9}
    assert word_meanings.english("another name") == {}
    assert word_meanings.english("2girls") == {"2girls": 1.0}
    assert word_meanings.english("2 girls") == {"2girls": 1.0}


def test_reloaded_tables_are_used_at_once(small_lists, monkeypatch):
    assert word_meanings.knows("少女")
    monkeypatch.setattr(tag_suggest_service, "_ZH_BLOBS", [("骑士", "knight", 9, 0)])

    assert word_meanings.knows("骑士")
    assert not word_meanings.knows("少女")
