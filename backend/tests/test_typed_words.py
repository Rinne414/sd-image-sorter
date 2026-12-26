"""A typed search taken apart: what it asks for, what it asks not to have, what only joins."""

from __future__ import annotations

from typing import Sequence

import pytest

from services import everyday_names, tag_suggest_service, typed_words, word_meanings
from services import typed_word_lists as lists
from services.everyday_names import EverydayNames

PHRASES = (
    "blue hair",
    "red eyes",
    "long hair",
    "no shoes",
    "looking back",
    "one eye closed",
    "cat girl",
    "group of girls",
    "next to each other",
    "colored skin",
)


@pytest.fixture(autouse=True)
def names(monkeypatch):
    """A few Chinese and Japanese names instead of the bundled lists."""
    everyday = {
        "1girl": EverydayNames("女孩", (), ("女の子",), ()),
        "2girls": EverydayNames("两个女孩", (), (), ()),
        "glasses": EverydayNames("眼镜", ("戴眼镜",), ("眼鏡",), ()),
        "hat": EverydayNames("帽子", (), (), ()),
        "shoes": EverydayNames("鞋", ("鞋子",), (), ()),
        "no_shoes": EverydayNames("没穿鞋", (), ("靴を履いていない",), ()),
        "footwear": EverydayNames("靴子", (), ("靴",), ()),
        "reading": EverydayNames("看书", (), (), ()),
        "smile": EverydayNames("笑", (), ("笑顔",), ()),
        "black_hair": EverydayNames("黑发", ("黑色头发",), (), ()),
        "red_hair": EverydayNames("红发", ("红色头发",), (), ()),
        "long_hair": EverydayNames("长发", ("长头发",), (), ()),
        "sword": EverydayNames("剑", (), ("剣",), ()),
        "watermark": EverydayNames("水印", (), (), ()),
        "flower": EverydayNames("花", (), (), ()),
        "embarrassed": EverydayNames("害羞", ("不好意思",), (), ()),
        "no_humans": EverydayNames(
            "空无一人", ("没有人",), ("誰もいない",), ("nobody",)
        ),
    }
    table = [(",".join(n.cjk), tag, 9, 0) for tag, n in everyday.items()]
    monkeypatch.setattr(everyday_names, "rows", lambda: everyday)
    monkeypatch.setattr(tag_suggest_service, "_ensure_loaded", lambda: None)
    monkeypatch.setattr(tag_suggest_service, "_ZH_BLOBS", table)
    monkeypatch.setattr(tag_suggest_service, "_VOCAB", [])
    monkeypatch.setattr(word_meanings, "_INDEX", None)


def is_phrase(stems: Sequence[str]) -> bool:
    return list(stems) in [word_meanings.latin_words(phrase) for phrase in PHRASES]


def is_here(tag: str) -> bool:
    return True


def read(query: str) -> list:
    """The words asked for; the ones it asks not to have begin with a minus."""
    return [
        f"-{word.typed}" if word.without else word.typed
        for word in typed_words.split(query, is_phrase, is_here)
    ]


@pytest.mark.parametrize(
    ("query", "words"),
    [
        (
            "a girl wearing glasses reading a book",
            ["girl", "glasses", "reading", "book"],
        ),
        ("Find me a picture of a cat, please", ["cat"]),
        ("someone sleeping on top of a hill", ["sleeping", "hill"]),
        ("photo", ["photo"]),
        ("the of a", []),
        ("chapter 5 snow 2024", ["chapter", "snow", "2024"]),
    ],
)
def test_words_that_only_ask_or_join_are_left_out(query, words):
    assert read(query) == words


@pytest.mark.parametrize(
    ("query", "words"),
    [
        ("blue hair, red eyes", ["blue hair", "red eyes"]),
        (
            "girl looking back with one eye closed",
            ["girl", "looking back", "one eye closed"],
        ),
        # The noun both words belong to is typed once.
        ("long blue hair", ["long hair", "blue hair"]),
        # A comma parts what stands on its two sides.
        ("blue, hair", ["blue", "hair"]),
        ("blue colored hair", ["blue hair"]),
        ("blue-coloured hair", ["blue hair"]),
        ("colored skin", ["colored skin"]),
        ("a bird's nest", ["bird", "nest"]),
    ],
)
def test_neighbours_that_are_one_tag_stay_together(query, words):
    assert read(query) == words


@pytest.mark.parametrize(
    ("query", "words"),
    [
        ("cat girl", ["cat girl"]),
        # Beside somebody is not somebody.
        ("a cat next to a girl", ["cat", "girl"]),
        ("a cat in front of the girl", ["cat", "girl"]),
        ("cats next to each other", ["cats", "next to each other"]),
        ("a pair of shoes", ["shoes"]),
        ("a group of hats", ["hats"]),
        ("group of girls", ["group of girls"]),
    ],
)
def test_what_stands_beside_something_is_no_part_of_it(query, words):
    assert read(query) == words


def test_a_face_made_of_signs_is_one_thing(monkeypatch):
    vocabulary = [(">_<", 900, 0, ""), (":3", 900, 0, "")]
    monkeypatch.setattr(tag_suggest_service, "_VOCAB", vocabulary)

    assert read("1girl, >_<, blue hair") == ["1girl", ">_<", "blue hair"]
    assert read("girl >_< blue hair :3") == ["girl", ">_<", "blue hair", ":3"]
    assert read("(>_<:1.2), smile") == [">_<", "smile"]
    assert read("女孩 >_<") == ["女孩", ">_<"]
    assert read("girl, no >_<, hat") == ["girl", "->_<", "hat"]


@pytest.mark.parametrize(
    ("query", "words"),
    [
        ("girl without glasses", ["girl", "-glasses"]),
        ("without any glasses or a hat, smile", ["-glasses", "-hat", "smile"]),
        ("she isn't wearing a hat", ["-hat"]),
        ("a cat but not holding a sword", ["cat", "-sword"]),
        ("cats not dogs", ["cats", "-dogs"]),
        ("hat isn't there, girl", ["-hat", "girl"]),
        ("text-free background", ["-text", "background"]),
        ("1girl -hat !glasses", ["1girl", "-hat", "-glasses"]),
        ("女孩没有眼镜", ["女孩", "-眼镜"]),
        ("女孩 没有 眼镜", ["女孩", "-眼镜"]),
        ("不戴帽子的女孩", ["-帽子", "女孩"]),
        ("沒有戴眼鏡的女孩", ["-戴眼鏡", "女孩"]),
        ("没拿着剑的女孩", ["-剑", "女孩"]),
        ("除了眼镜以外", ["-眼镜"]),
        ("除眼镜外的帽子", ["-眼镜", "帽子"]),
        ("唔要眼鏡", ["-眼鏡"]),
        ("女孩 没有别人", ["女孩", "-别人"]),
        ("眼鏡をかけていない女の子", ["-眼鏡", "女の子"]),
        ("眼鏡のない女の子", ["-眼鏡", "女の子"]),
    ],
)
def test_what_must_not_be_there(query, words):
    assert read(query) == words


@pytest.mark.parametrize(
    ("query", "words"),
    [
        ("hat no", ["-hat"]),
        ("帽子不要", ["-帽子"]),
        ("女孩 帽子 不要", ["女孩", "-帽子"]),
        ("眼鏡不要の女の子", ["-眼鏡", "女の子"]),
        ("女の子、眼鏡なし", ["女の子", "-眼鏡"]),
        # 没有 at the end of a run begins something new when more follows.
        ("帽子没有 眼镜", ["帽子", "-眼镜"]),
    ],
)
def test_a_not_behind_the_thing_is_about_the_thing_before(query, words):
    assert read(query) == words


@pytest.mark.parametrize(
    ("query", "words"),
    [
        ("no hats, glasses, or weapons", ["-hats", "-glasses", "-weapons"]),
        ("without text or watermark or hat", ["-text", "-watermark", "-hat"]),
        ("不要帽子和眼镜", ["-帽子", "-眼镜"]),
        ("不要帽子、眼镜、水印", ["-帽子", "-眼镜", "-水印"]),
        ("帽子和眼镜都不要", ["-帽子", "-眼镜"]),
        ("帽子眼镜水印都不要", ["-帽子", "-眼镜", "-水印"]),
        ("exclude: hat, glasses", ["-hat", "-glasses"]),
        ("不要：帽子，眼镜", ["-帽子", "-眼镜"]),
    ],
)
def test_one_not_can_be_about_several_things(query, words):
    assert read(query) == words


@pytest.mark.parametrize(
    ("query", "words"),
    [
        ("without glasses and smiling", ["-glasses", "smiling"]),
        ("without glasses and with a hat", ["-glasses", "hat"]),
        ("with no hat and red shoes", ["-hat", "red", "shoes"]),
        ("without glasses, hat", ["-glasses", "hat"]),
        ("不戴眼镜但是戴帽子", ["-戴眼镜", "帽子"]),
        ("不要眼镜要帽子", ["-眼镜", "帽子"]),
        ("不要笑 要冷酷表情的女孩", ["-笑", "冷酷", "女孩"]),
        ("帽子をかぶっていなくて眼鏡をかけている女の子", ["-帽子", "眼鏡", "女の子"]),
        ("hat: no, glasses: yes", ["-hat", "glasses"]),
        ("rain without them", ["rain"]),
    ],
)
def test_a_not_ends_where_something_new_begins(query, words):
    assert read(query) == words


@pytest.mark.parametrize(
    ("query", "words"),
    [
        ("hair that isn't blue", ["hair", "-blue hair"]),
        ("头发不是黑色的女孩", ["头发", "-黑色头发", "女孩"]),
    ],
)
def test_hair_that_is_not_blue_is_still_hair(query, words):
    assert read(query) == words


@pytest.mark.parametrize(
    ("query", "words"),
    [
        # "red eyes" and "long hair" are names here: the noun belongs to the look.
        ("blue hair but not long", ["blue hair", "-long hair"]),
        ("女孩黑发但不是黑色", ["女孩", "黑发", "-黑色头发"]),
        # Once read as "no black hair", the opposite.
        ("黑色头发 不要长的", ["黑色头发", "-长头发"]),
        ("头发很长的女孩", ["头发", "女孩"]),
        ("a cat girl, not blue", ["cat girl", "-blue"]),
        ("a hat but not blue", ["hat", "-blue"]),
    ],
)
def test_a_look_that_must_not_be_there_is_about_the_thing_before(query, words):
    assert read(query) == words


@pytest.mark.parametrize(
    ("query", "words"),
    [
        ("hat or glasses", ["hat", "|glasses"]),
        ("a girl with a hat, or glasses", ["girl", "hat", "|glasses"]),
        ("hat/glasses", ["hat", "|glasses"]),
        ("cat or dog or bird, hat", ["cat", "|dog", "|bird", "hat"]),
        ("戴帽子或戴眼镜的女孩", ["帽子", "|戴眼镜", "女孩"]),
        ("帽子或者眼镜", ["帽子", "|眼镜"]),
        ("帽子 或者 眼镜", ["帽子", "|眼镜"]),
        # The noun both looks belong to is typed once.
        ("long or blue hair", ["long hair", "|blue hair"]),
        ("cat or cat girl", ["cat", "|cat girl"]),
        ("黑色或红色头发的女孩", ["黑色头发", "|红色头发", "女孩"]),
        ("黑色或帽子", ["黑色", "|帽子"]),
        # Nothing to choose from: neither may be there, or nobody asked for the first.
        ("without hat or glasses", ["-hat", "-glasses"]),
        ("帽子或眼镜都不要", ["-帽子", "-眼镜"]),
        ("girl, someone or a hat", ["girl", "hat"]),
        ("hat and glasses", ["hat", "glasses"]),
    ],
)
def test_one_of_two_things_is_enough(query, words):
    found = typed_words.split(query, is_phrase, is_here)
    marks = ["-" if w.without else "|" if w.either else "" for w in found]
    assert [mark + w.typed for mark, w in zip(marks, found)] == words


@pytest.mark.parametrize(
    "query", ["looking away from the viewer", "looking away from camera"]
)
def test_away_from_the_viewer_does_not_ask_for_the_viewer(query):
    assert read(f"girl {query}, hat") == ["girl", "away", "hat"]


@pytest.mark.parametrize(
    ("query", "words"),
    [
        ("not only a hat", ["hat"]),
        ("never mind, blue hair", ["blue hair"]),
        ("i don't know, a hat", ["hat"]),
        ("有没有戴眼镜的女孩", ["戴眼镜", "女孩"]),
        ("除了眼镜还有帽子", ["眼镜", "帽子"]),
        ("别墅前的女孩", ["别墅前", "女孩"]),
        ("告别的女孩", ["女孩"]),
        ("一脸不高兴的女孩", ["不高兴", "女孩"]),
        ("女孩不好意思的表情", ["女孩", "不好意思"]),
        # Pinned to something, not "do not".
        ("帽子上别着眼镜的女孩", ["帽子", "眼镜", "女孩"]),
        ("帽子上别了一朵花", ["帽子", "花"]),
        ("少ない帽子", ["帽子"]),
    ],
)
def test_a_word_that_only_looks_like_a_not(query, words):
    assert read(query) == words


def test_a_japanese_title_with_no_in_it_is_a_title(monkeypatch):
    vocabulary = [("kimetsu_no_yaiba", 900, 3, "kimetsu_no_yaiba")]
    monkeypatch.setattr(tag_suggest_service, "_VOCAB", vocabulary)

    assert read("kimetsu no yaiba, no hat") == ["kimetsu no yaiba", "-hat"]


@pytest.mark.parametrize(
    ("query", "absent"),
    [
        ("no one", "people"),
        ("nobody", "people"),
        ("空无一人", "人"),
        ("誰もいない", "誰"),
    ],
)
def test_nobody_is_about_people(query, absent, monkeypatch):
    if query == "no one":
        rows = {
            **everyday_names.rows(),
            "no_humans": EverydayNames("空无一人", (), (), ("no one",)),
        }
        monkeypatch.setattr(everyday_names, "rows", lambda: rows)
    (word,) = typed_words.split(query, is_phrase, is_here)

    assert (word.typed, word.without, word.absent) == (query, False, absent)


def test_what_is_only_worth_telling_when_unwanted():
    # A single character no list knows, or "anyone": passed over, unless it must not be there.
    assert read("anyone with a hat") == ["hat"]
    assert read("someone") == ["someone"]
    assert read("有人的帽子") == ["人", "帽子"]
    assert read("not anyone, hat") == ["-anyone", "hat"]
    assert read("笛和女孩") == ["女孩"]
    assert read("没有笛的女孩") == ["-笛", "女孩"]
    # Typed by itself it is what is looked for.
    assert read("笛") == ["笛"]


def test_a_tag_that_says_something_is_missing_keeps_the_thing():
    for query, absent in (
        ("no shoes", "shoes"),
        ("没穿鞋", "鞋"),
        ("靴を履いていない", "靴"),
    ):
        (word,) = typed_words.split(query, is_phrase, is_here)
        assert (word.typed, word.without, word.absent) == (query, False, absent)


@pytest.mark.parametrize(
    ("query", "words"),
    [
        ("找一张戴眼镜的女孩的图片", ["戴眼镜", "女孩"]),
        ("我想找正在看书的女孩", ["看书", "女孩"]),
        # Longer names win over the words to pass over: 两个 alone says nothing.
        ("两个女孩", ["两个女孩"]),
        ("女孩在旋转木马旁边看书", ["女孩", "旋转木马", "看书"]),
        ("不同的帽子", ["帽子"]),
        ("主角戴着帽子的表情", ["帽子"]),
        ("戴帽子的女孩角色", ["帽子", "女孩"]),
    ],
)
def test_chinese_words_that_only_ask_or_join_are_left_out(query, words):
    assert read(query) == words


@pytest.mark.parametrize(
    ("query", "words"),
    [
        ("红白帽子", ["红", "白", "帽子"]),
        ("红蓝相间的帽子", ["红", "蓝", "帽子"]),
        ("粉红色帽子", ["粉红色", "帽子"]),
    ],
)
def test_two_colours_in_a_row_are_two_words(query, words):
    assert read(query) == words


@pytest.mark.parametrize(
    ("query", "looked_for"),
    [
        ("红色双马尾女孩", ["红色头发", "双马尾", "女孩"]),
        ("红色的双马尾", ["红色头发", "双马尾"]),
        ("穿红高跟鞋的女孩", ["红鞋子", "高跟鞋", "女孩"]),
        ("红色或黑色双马尾", ["红色头发", "黑色头发", "双马尾"]),
        ("red twintails", ["red hair", "twintails"]),
        ("red or black twintails", ["red hair", "black hair", "twintails"]),
        ("red and black twintails", ["red hair", "black hair", "twintails"]),
        ("黑长发", ["黑头发", "长发"]),
        ("留黑长发的女孩", ["黑头发", "长发", "女孩"]),
        ("赤のツインテール", ["赤头发", "ツインテール"]),
        # Several colours of one thing.
        ("红黑头发", ["红头发", "黑头发"]),
        ("红和黑头发", ["红头发", "黑头发"]),
        ("红色和黑色头发", ["红色头发", "黑色头发"]),
        ("红、黑或红色头发", ["红头发", "黑头发", "红色头发"]),
        # Nothing of the kind is red: only the wall is said, wanted or not.
        ("红墙", ["墙"]),
        # Two things: the comma parts them, and so does an "and".
        ("红色，双马尾", ["红色", "双马尾"]),
        ("红色和双马尾", ["红色", "双马尾"]),
        ("red, twintails", ["red", "twintails"]),
    ],
)
def test_a_colour_in_front_of_a_hairstyle_is_the_colour_of_the_hair(
    query, looked_for, monkeypatch
):
    everyday = {
        "twintails": EverydayNames("双马尾", (), ("ツインテール",), ()),
        "high_heels": EverydayNames("高跟鞋", (), (), ()),
        "red_hair": EverydayNames("红发", ("红色头发",), (), ()),
        "black_hair": EverydayNames("黑发", ("黑色头发",), (), ()),
        "long_hair": EverydayNames("长发", (), (), ()),
        "wall": EverydayNames("墙", (), (), ()),
        "1girl": EverydayNames("女孩", (), (), ()),
    }
    tags = (*everyday, "red_footwear")
    vocabulary = [(tag, 900, 0, "") for tag in tags]
    monkeypatch.setattr(everyday_names, "rows", lambda: everyday)
    monkeypatch.setattr(tag_suggest_service, "_VOCAB", vocabulary)

    words = typed_words.split(query, is_phrase, lambda tag: True)

    assert [word.compared for word in words] == looked_for


def test_the_colour_of_a_wall_that_must_not_be_there_leaves_the_wall_unwanted(
    monkeypatch,
):
    everyday = {"wall": EverydayNames("墙", (), (), ())}
    monkeypatch.setattr(everyday_names, "rows", lambda: everyday)

    assert [
        (w.typed, w.without) for w in typed_words.split("不要红墙", is_phrase, is_here)
    ] == [("墙", True)]


@pytest.mark.parametrize(
    ("query", "words"),
    [
        ("ピンクの服の女の子", ["ピンクの服", "女の子"]),
        ("ピンクのハイヒール", ["ピンク", "ハイヒール"]),
        # 赤い服の女 is what a character is called, 服を着る to get dressed.
        ("赤い服の女の子", ["赤い服", "女の子"]),
        ("赤い服の女", ["赤い服の女"]),
        ("赤の服を着た女の子", ["赤の服", "女の子"]),
    ],
)
def test_a_colour_and_a_thing_in_japanese(query, words, monkeypatch):
    everyday = {
        "1girl": EverydayNames("女孩", (), ("女の子",), ()),
        "clothes": EverydayNames("衣服", (), ("服",), ()),
        "high_heels": EverydayNames("高跟鞋", (), ("ハイヒール",), ()),
        "dressing": EverydayNames("穿衣服", (), ("服を着る",), ()),
    }
    table = [
        *((",".join(names.cjk), tag, 9, 0) for tag, names in everyday.items()),
        ("赤い服の女", "lady_in_red_(ib)", 9, 4),
        ("ピンクの", "pink-framed_eyewear", 9, 0),
    ]
    vocabulary = [(tag, 900, 0, "") for tag in ("red_dress", "pink_dress")]
    monkeypatch.setattr(everyday_names, "rows", lambda: everyday)
    monkeypatch.setattr(tag_suggest_service, "_ZH_BLOBS", table)
    monkeypatch.setattr(tag_suggest_service, "_VOCAB", vocabulary)

    assert read(query) == words


def test_a_pasted_prompt_is_read_without_weights_and_loras():
    prompt = "(blue hair:1.2), <lora:umbrella_v2:0.8>, [red eyes], 1girl, blue hair"

    assert read(prompt) == ["blue hair", "red eyes", "1girl"]


def test_of_a_whole_text_from_webui_only_the_prompt_is_read():
    pasted = (
        "1girl, blue hair, {{smile}}\n"
        "Negative prompt: text, watermark, hat\n"
        "Steps: 30, Sampler: Euler a, CFG scale: 7, Seed: 1234"
    )

    assert read(pasted) == ["1girl", "blue hair", "smile"]


def test_a_weight_below_zero_pushes_away():
    assert read("1.3::blue hair::, -1::hat::, smile") == ["blue hair", "-hat", "smile"]
    assert read("(hat:-1), smile") == ["-hat", "smile"]


def test_the_words_of_the_lists_are_written_as_they_are_compared():
    """無し is compared as 无し: a word written otherwise in the lists is never found."""
    words = [*lists.CJK_MARKS, *lists.JOINERS, *lists.VERBS, *lists.SUFFIXES]
    words += [*lists.HANDLING, *lists.PEOPLE, *lists.REST_MARKS, *lists.AND_BY_ITSELF]

    assert [word for word in words if everyday_names.fold(word) != word] == []
