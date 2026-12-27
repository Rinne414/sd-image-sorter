"""The closest pictures to a few words: ranked, never an empty hand, never a silent guess."""

from __future__ import annotations

import pytest

from services import closest_search, everyday_names, tag_suggest_service, word_meanings
from services.everyday_names import EverydayNames


@pytest.fixture
def names(monkeypatch):
    """A few everyday names instead of the bundled lists."""
    everyday = {
        "umbrella": EverydayNames("雨伞", ("伞",), ("傘",), ("parasol",)),
        "rain": EverydayNames("下雨", ("雨", "下雨天"), (), ("rainy",)),
        "1girl": EverydayNames("一个女孩", ("女孩", "女生"), (), ("girl",)),
        "tree": EverydayNames("树", ("大树",), (), ()),
        "reading": EverydayNames("看书", ("读书",), (), ()),
    }
    table = [
        ("一个女孩,女孩,女生", "1girl", 900, 0),
        ("雨伞,伞,傘", "umbrella", 500, 0),
        ("红色雨伞", "red_umbrella", 300, 0),
        ("下雨,雨,下雨天", "rain", 200, 0),
        ("树,大树", "tree", 100, 0),
        ("看书,读书", "reading", 90, 0),
        ("飞碟", "ufo", 5, 0),
    ]
    monkeypatch.setattr(everyday_names, "rows", lambda: everyday)
    monkeypatch.setattr(tag_suggest_service, "_ensure_loaded", lambda: None)
    monkeypatch.setattr(tag_suggest_service, "_ZH_BLOBS", table)
    monkeypatch.setattr(tag_suggest_service, "_ZH_IS_OWN", False)
    monkeypatch.setattr(word_meanings, "_INDEX", None)


@pytest.fixture
def library(test_db, names):
    """Ten pictures: what each one shows is in its file name."""

    def add(name: str, tags: list, prompt: str | None = None) -> int:
        image_id = test_db.add_image(
            path=f"/p/{name}.png", filename=f"{name}.png", prompt=prompt
        )
        test_db.add_tags(
            image_id,
            [{"tag": tag, "confidence": confidence} for tag, confidence in tags],
        )
        return image_id

    girl = ("1girl", 0.99)
    return {
        "umbrella in the rain": add("a", [girl, ("umbrella", 0.95), ("rain", 0.9)]),
        "red umbrella": add("b", [girl, ("red umbrella", 0.8), ("umbrella", 0.8)]),
        "rain only": add("c", [girl, ("rain", 0.9)]),
        "reading under a tree": add("d", [girl, ("reading", 0.9), ("tree", 0.9)]),
        "tree only": add("e", [("tree", 0.9), ("scenery", 0.9)]),
        "plain girl": add("f", [girl]),
        "another girl": add("g", [girl]),
        "written only": add(
            "h", [girl], prompt="1girl, holding a snowboard, <lora:umbrella_v2:1>"
        ),
        "two words": add("i", [girl, ("blue_hair", 0.9), ("red_eyes", 0.9)]),
        "colours swapped": add("j", [girl, ("red_hair", 0.9), ("blue_eyes", 0.9)]),
    }


def search(library: dict, query: str, **options) -> closest_search.Closest:
    return closest_search.rank(query, sorted(library.values()), **options)


def found(library: dict, query: str, *, allowed=None) -> list:
    """The names of the pictures found, best first."""
    by_id = {image_id: name for name, image_id in library.items()}
    order = sorted(library.values()) if allowed is None else allowed
    return [by_id[i] for i in closest_search.rank(query, order).ids]


def test_a_chinese_sentence_finds_the_picture_it_describes(library):
    result = search(library, "下雨天撑伞的女孩")

    assert result.ids[0] == library["umbrella in the rain"]
    # That one alone shows everything that was asked for; the rest come after it.
    assert result.complete == 1
    assert [(word.typed, word.tags) for word in result.words] == [
        ("下雨天", ["rain"]),
        ("伞", ["umbrella"]),
        ("女孩", ["1girl"]),
    ]


def test_english_words_need_not_stand_together(library):
    assert found(library, "girl reading under a tree")[0] == "reading under a tree"
    assert found(library, "umbrellas, rainy")[0] == "umbrella in the rain"


def test_two_words_that_are_one_tag_stay_together(library):
    assert found(library, "blue hair")[0] == "two words"
    assert found(library, "blue eyes")[0] == "colours swapped"


def test_the_colours_of_two_things_are_not_mixed_up(library):
    result = search(library, "blue hair, red eyes")

    # Red hair with blue eyes has all four words, but not what was asked for.
    assert result.ids[:2] == [library["two words"], library["colours swapped"]]
    assert result.complete == 1
    assert [(word.typed, word.tags) for word in result.words] == [
        ("blue hair", ["blue_hair"]),
        ("red eyes", ["red_eyes"]),
    ]


def test_red_clothes_are_no_red_eyes_with_clothes(library, test_db, monkeypatch):
    everyday = {
        **everyday_names.rows(),
        "clothes": EverydayNames("衣服", (), (), ("outfit",)),
    }
    vocabulary = [(f"red_{thing}", 900, 0, "") for thing in ("dress", "jacket", "eyes")]
    monkeypatch.setattr(everyday_names, "rows", lambda: everyday)
    monkeypatch.setattr(tag_suggest_service, "_VOCAB", vocabulary)
    places = {row[0]: at for at, row in enumerate(vocabulary)}
    monkeypatch.setattr(tag_suggest_service, "_VOCAB_INDEX", places)
    monkeypatch.setattr(word_meanings, "_INDEX", None)

    def add(name: str, *tags: str) -> int:
        image_id = test_db.add_image(path=f"/p/{name}.png", filename=f"{name}.png")
        test_db.add_tags(image_id, [{"tag": t, "confidence": 0.9} for t in tags])
        return image_id

    add("k", "1girl", "red_eyes", "clothes")
    red = {add("l", "1girl", "red_dress"), add("m", "1girl", "red jacket")}
    pictures = [row for row in range(1, max(red) + 1)]

    for query in ("穿红色衣服的女孩", "girl in a red outfit"):
        result = closest_search.rank(query, pictures)
        assert set(result.ids[: result.complete]) == red, query


def test_what_must_not_be_there_is_left_out(library):
    result = search(library, "女孩没有雨伞")

    assert library["umbrella in the rain"] not in result.ids
    assert library["red umbrella"] not in result.ids
    assert result.complete == len(result.ids) == 7
    assert [(word.typed, word.without) for word in result.words] == [
        ("女孩", False),
        ("雨伞", True),
    ]
    # Asked for alone, everything else is right, in the order of the Gallery.
    assert search(library, "without umbrella").complete == 8
    assert search(library, "no umbrella, no rain").complete == 7


def test_a_tag_for_something_missing_counts_when_the_library_uses_it(
    library, test_db, monkeypatch
):
    everyday = {
        "no_shoes": EverydayNames("没穿鞋", (), (), ("shoeless",)),
        "shoes": EverydayNames("鞋", (), (), ("shoe",)),
        **everyday_names.rows(),
    }
    table = [("没穿鞋", "no_shoes", 9, 0), ("鞋", "shoes", 9, 0)]
    monkeypatch.setattr(everyday_names, "rows", lambda: everyday)
    monkeypatch.setattr(
        tag_suggest_service, "_ZH_BLOBS", [*tag_suggest_service._ZH_BLOBS, *table]
    )

    def add(name: str, *tags: str) -> int:
        image_id = test_db.add_image(path=f"/p/{name}.png", filename=f"{name}.png")
        test_db.add_tags(image_id, [{"tag": tag, "confidence": 0.9} for tag in tags])
        return image_id

    barefoot = add("barefoot", "1girl", "no_shoes")
    in_shoes = [add(f"shoes{n}", "1girl", "shoes") for n in range(3)]
    ids = [*library.values(), barefoot, *in_shoes]
    for query in ("girl no shoes", "没穿鞋的女孩", "shoeless girl"):
        result = closest_search.rank(query, ids)
        assert (result.ids[0], result.complete) == (barefoot, 1)
        assert not set(in_shoes) & set(result.ids)

    # One picture against many: the tag is hardly used, so it cannot be the measure.
    ids += [add(f"more{n}", "1girl", "shoes") for n in range(12)]
    for query, thing in (("girl no shoes", "shoes"), ("girl, shoeless", "shoe")):
        result = closest_search.rank(query, ids)
        assert result.ids[0] == barefoot
        assert result.complete == len(result.ids) == 10
        assert result.words[1][:2] == (thing, ["shoes"]) and result.words[1].without


@pytest.fixture
def people(test_db, names, monkeypatch):
    """Streets with and without people, and pictures with one, two and more of them."""
    everyday = {
        "no_humans": EverydayNames(
            "没有人", ("空无一人",), ("誰もいない",), ("nobody",)
        ),
        "2girls": EverydayNames("两个女孩", (), (), ()),
        "street": EverydayNames("街道", (), (), ()),
        **everyday_names.rows(),
    }
    table = [("没有人,空无一人,誰もいない", "no_humans", 9, 0)]
    table += [("两个女孩", "2girls", 9, 0), ("街道", "street", 9, 0)]
    monkeypatch.setattr(everyday_names, "rows", lambda: everyday)
    monkeypatch.setattr(
        tag_suggest_service, "_ZH_BLOBS", [*tag_suggest_service._ZH_BLOBS, *table]
    )

    def add(name: str, *tags: str, prompt: str | None = None) -> int:
        image_id = test_db.add_image(
            path=f"/p/{name}.png", filename=f"{name}.png", prompt=prompt
        )
        test_db.add_tags(image_id, [{"tag": tag, "confidence": 0.9} for tag in tags])
        return image_id

    return {
        "empty street": add("s1", "street", "no_humans", prompt="street, 1girl"),
        "street nobody looked at": add("s2", "street"),
        "girl in the street": add("s3", "street", "1girl", "solo"),
        "written girl in the street": add("s4", "street", prompt="a girl, street"),
        "two girls": add("p2", "2girls", "multiple_girls"),
        "three girls": add("p3", "3girls", "multiple_girls"),
        "girl and boy": add("p4", "1girl", "1boy"),
        "girl alone": add("p5", "1girl", "solo"),
        "one girl counted": add("p6", "1girl"),
    }


@pytest.mark.parametrize(
    "query",
    [
        "street without people",
        "没有人的街道",
        "空无一人的街道",
        "街道 誰もいない",
        "street nobody",
    ],
)
def test_without_people_means_without_anybody_on_the_picture(people, query):
    result = search(people, query)

    # The tagger saw that the first one is empty, whatever its prompt says.
    assert found(people, query) == ["empty street", "street nobody looked at"]
    assert result.complete == 2


def test_people_are_whoever_is_on_a_picture(people):
    with_somebody = set(people) - {"street nobody looked at"}

    assert set(found(people, "people")) == with_somebody
    assert set(found(people, "街道上的人")[:3]) == {
        "empty street",  # its prompt says 1girl
        "girl in the street",
        "written girl in the street",
    }


@pytest.mark.parametrize("query", ["女孩 没有其他人", "女孩 没有人", "女孩, nobody"])
def test_nobody_else_leaves_the_one_who_was_asked_for(people, query):
    names = found(people, query)

    assert set(names[:2]) == {"girl in the street", "girl alone"}
    assert "one girl counted" in names
    assert not {"girl and boy", "two girls", "three girls", "empty street"} & set(names)


def test_nobody_else_beside_two_girls_does_not_mean_one_alone(people):
    result = search(people, "两个女孩 没有其他人")

    assert result.ids == [people["two girls"]]
    # Said in the word typed: the tags that count people would only confuse.
    assert result.words[1][:2] == ("其他人", []) and result.words[1].without


def test_a_word_only_in_the_prompt_is_found_but_not_inside_a_lora_name(library):
    assert found(library, "snowboard") == ["written only"]
    assert "written only" not in found(library, "umbrella")


def test_the_beginning_of_a_word_is_a_last_resort(library):
    assert found(library, "snowb") == ["written only"]
    # Fewer than four letters would match nearly anything.
    assert found(library, "sno") == []


@pytest.fixture
def picture(test_db):
    """Adds one more picture: its tags, and its prompt."""

    def add(name: str, *tags: str, prompt: str | None = None) -> int:
        image_id = test_db.add_image(
            path=f"/p/{name}.png", filename=f"{name}.png", prompt=prompt
        )
        test_db.add_tags(image_id, [{"tag": tag, "confidence": 0.9} for tag in tags])
        return image_id

    return add


@pytest.fixture
def vocabulary(monkeypatch):
    """These tags are all that Danbooru has: ``vocabulary("cross", "standing")``."""

    def only(*tags: str) -> None:
        rows = [(tag, 900, 0, "") for tag in tags]
        monkeypatch.setattr(tag_suggest_service, "_VOCAB", rows)
        monkeypatch.setattr(
            tag_suggest_service,
            "_VOCAB_INDEX",
            {tag: at for at, tag in enumerate(tags)},
        )

    return only


def test_a_word_that_is_a_tag_finds_only_that_form_of_it(picture, names, vocabulary):
    vocabulary("cross", "crossed_arms", "standing", "microphone_stand", "fishing")
    cross, arms = picture("cross", "cross"), picture("arms", "crossed_arms")
    stands, stage = picture("stands", "standing"), picture("stage", "microphone_stand")
    ids = [cross, arms, stands, stage]

    assert closest_search.rank("cross", ids).ids == [cross]
    assert closest_search.rank("crosses", ids).ids == [cross]
    assert closest_search.rank("standing", ids).ids == [stands]
    # No tag is called "stands", so it may be either.
    assert set(closest_search.rank("she stands", ids).ids) == {stands, stage}


def test_a_prompt_is_found_by_one_or_many(library, picture):
    fairy = picture("fairy", prompt="a small fairy, two boxes on the floor")

    for query in ("fairy", "fairies", "box", "boxes"):
        assert closest_search.rank(query, [*library.values(), fairy]).ids == [fairy]


def test_a_colour_by_itself_finds_everything_in_that_colour(library):
    result = search(library, "蓝色")

    assert set(result.ids) == {library["two words"], library["colours swapped"]}
    assert result.complete == 2
    assert result.words == [
        closest_search.ReadWord("蓝色", ["blue_eyes", "blue_hair"], 2, True)
    ]


def test_a_colour_in_chinese_is_no_fruit_and_nobody_s_name(library, picture):
    dress = picture("dress", "orange_dress")
    fruit = picture("fruit", "orange_(fruit)")
    everything = [*library.values(), dress, fruit]
    result = closest_search.rank("橙色", everything)

    assert result.ids == [dress]
    assert result.words[0].tags == ["orange_dress"]
    assert fruit in closest_search.rank("orange", everything).ids


def test_yellow_is_not_read_as_blonde_hair():
    assert word_meanings.english("yellow") == {}
    assert "blonde_hair" in word_meanings.english("yellow hair")


def test_a_part_of_the_body_is_looked_for_by_its_english_word(library, picture):
    hands = picture("hands", "hand_on_own_hip")
    written = picture("written", prompt="open hands")
    result = closest_search.rank("手", [*library.values(), hands, written])

    assert set(result.ids) == {hands, written}
    assert result.words[0].known


def test_a_chinese_word_finds_the_english_one_in_a_prompt(library, picture):
    written = picture("written", prompt="a girl under a big umbrella at night")
    result = closest_search.rank("伞", [*library.values(), written])

    assert set(result.ids) == {
        library["umbrella in the rain"],
        library["red umbrella"],
        written,
    }
    # The tagger's word counts for more than the prompt's.
    assert result.ids[-1] == written
    assert result.complete == 3


def test_a_name_nobody_has_is_read_as_the_words_it_is_made_of(
    library, picture, monkeypatch
):
    everyday = {
        "dress": EverydayNames("连衣裙", (), ("ドレス",), ()),
        **everyday_names.rows(),
        "1girl": EverydayNames("一个女孩", ("女孩",), ("女の子",), ("girl",)),
    }
    table = [("ドレスの女の子", "sakura_(game)", 9, 4)]
    monkeypatch.setattr(everyday_names, "rows", lambda: everyday)
    monkeypatch.setattr(
        tag_suggest_service, "_ZH_BLOBS", [*tag_suggest_service._ZH_BLOBS, *table]
    )
    dressed = picture("dressed", "1girl", "dress")
    result = closest_search.rank("ドレスの女の子", [*library.values(), dressed])

    assert result.ids[0] == dressed and result.complete == 1
    assert [word.typed for word in result.words] == ["ドレス", "女の子"]

    somebody = picture("somebody", "1girl", "sakura_(game)")
    result = closest_search.rank("ドレスの女の子", [dressed, somebody])
    assert result.ids == [somebody]


def test_a_face_made_of_signs_is_found_by_tag_and_by_prompt(
    library, picture, vocabulary
):
    vocabulary(">_<")
    tagged = picture("tagged", "1girl", ">_<")
    written = picture("written", "1girl", prompt="1girl, >_<, smile")
    ids = [*library.values(), tagged, written]

    assert closest_search.rank("girl >_<", ids).ids[:2] == [tagged, written]
    assert closest_search.rank("girl >_<", ids).complete == 2
    without = closest_search.rank("girl, no >_<", ids)
    assert not {tagged, written} & set(without.ids)


def test_a_word_of_which_only_a_part_is_known_is_known(library):
    result = search(library, "大雨伞")

    assert result.ids[0] in (library["umbrella in the rain"], library["red umbrella"])
    assert [(word.tags[0], word.known) for word in result.words] == [("umbrella", True)]


def test_a_known_word_the_library_has_none_of_gets_no_other_word(
    library, picture, names, monkeypatch
):
    more = {
        "holding": EverydayNames("拿着", (), (), ()),
        "holding_sword": EverydayNames("持剑", ("拿着剑",), (), ()),
        "child": EverydayNames("小孩", ("孩子",), (), ()),
        "1boy": EverydayNames("一个男孩", ("男孩子",), (), ()),
        "white_dress": EverydayNames("白裙", ("白色连衣裙",), (), ()),
        "dress": EverydayNames("裙子", ("连衣裙",), (), ()),
    }
    everyday = {**everyday_names.rows(), **more}
    table = [(",".join(row.cjk), tag, 50, 0) for tag, row in more.items()]
    monkeypatch.setattr(everyday_names, "rows", lambda: everyday)
    monkeypatch.setattr(
        tag_suggest_service, "_ZH_BLOBS", [*tag_suggest_service._ZH_BLOBS, *table]
    )
    picture("holding a cup", "holding")
    picture("a boy", "1boy")
    picture("a dress", "dress")

    for word in ("拿着剑", "孩子"):  # no 拿着, no 男孩子
        [read] = search(library, word).words
        assert (read.tags, read.pictures, read.known) == ([], 0, True), word
    # Only what the word is a kind of helps, and that is no match.
    result = search(library, "白色连衣裙")
    [read] = result.words
    assert (read.tags, read.pictures, read.nearest) == (["dress"], 1, True)
    assert result.complete == 0


@pytest.mark.parametrize("more", ["", ", no snowboard"])
def test_a_part_of_the_only_thing_asked_for_is_close_and_no_match(
    library, monkeypatch, more
):
    everyday = {
        "blue_umbrella": EverydayNames("蓝色雨伞", (), (), ()),
        **everyday_names.rows(),
    }
    monkeypatch.setattr(everyday_names, "rows", lambda: everyday)

    result = search(library, f"blue umbrella{more}")

    # Blue hair comes too, behind the umbrellas. None of them is a blue umbrella.
    umbrellas = {library["umbrella in the rain"], library["red umbrella"]}
    assert set(result.ids[:2]) == umbrellas and len(result.ids) == 4
    assert result.complete == 0
    assert result.words[0] == closest_search.ReadWord("blue umbrella", [], 0, True)


def test_a_slip_of_the_keys_finds_the_word_that_was_meant(library, vocabulary):
    vocabulary("umbrella", "tree")
    umbrellas = {library["umbrella in the rain"], library["red umbrella"]}

    for typed in ("umbrela", "umberlla", "umbrellla", "umbrelka", "umbrelas"):
        result = search(library, f"girl with {typed}")
        assert set(result.ids[:2]) == umbrellas, typed
        # It is said to be a guess, and none of them counts as what was typed.
        assert result.words[1] == closest_search.ReadWord(
            typed, ["umbrella"], 2, True, nearest=True
        )
        assert result.complete == 0


def test_what_is_a_word_or_a_name_is_no_slip_of_the_keys(library, picture, vocabulary):
    vocabulary("umbrella", "treasure", "scenery")
    ids = [
        *library.values(),
        picture("treasure", "treasure_chest"),
        picture("somebody", "serena_(pokemon)"),
        picture("written", prompt="a wild sceneri"),
    ]

    def read(typed: str) -> list:
        return closest_search.rank(typed, ids).words[0].tags

    assert read("treasury") == ["treasure_chest"]
    # Too short to tell, too many slips, another first letter, and nobody of that name.
    assert read("tre") == read("umbra") == read("nmbrella") == read("serene") == []
    # Danbooru has the word itself: this library just has no picture of it.
    vocabulary("umbrella", "treasure", "treasury")
    assert read("treasury") == []
    # Written like that in a prompt, it is found like that.
    assert closest_search.rank("sceneri", ids).ids == [ids[-1]]


def test_the_tags_of_a_word_are_named_surest_first_then_plain_then_common(
    picture, names, vocabulary
):
    vocabulary()
    ids = [picture(f"a{n}", "blue_sky") for n in range(3)]
    ids += [picture(f"b{n}", "blue_eyes") for n in range(5)]
    ids += [picture(f"c{n}", "blue_and_white_porcelain") for n in range(9)]

    for typed in ("blue", "蓝色"):
        (word,) = closest_search.rank(typed, ids).words
        assert word.tags == ["blue_eyes", "blue_sky"]

    ids.append(picture("d", "blue"))
    assert closest_search.rank("blue", ids).words[0].tags == ["blue"]


def test_words_nobody_knows_are_named_and_the_others_still_count(library):
    result = search(library, "雨伞 魑魅魍魉")

    # Both pictures with an umbrella have every word that could be looked for.
    assert set(result.ids) == {library["umbrella in the rain"], library["red umbrella"]}
    assert result.complete == 2
    assert [(word.typed, word.known) for word in result.words] == [
        ("雨伞", True),
        ("魑魅魍魉", False),
    ]


@pytest.mark.parametrize(
    "query",
    ["girl without 雨伞", "girl no 雨伞", "女孩 without umbrella", "女孩 no umbrella"],
)
def test_what_must_not_be_there_may_be_said_in_another_language(library, query):
    result = search(library, query)

    # Once read as one name, "雨伞 girl", which nobody knows: no umbrella was left out.
    assert library["umbrella in the rain"] not in result.ids
    assert library["red umbrella"] not in result.ids
    assert [(w.tags, w.without) for w in result.words] == [
        (["1girl"], False),
        (["umbrella"], True),
    ]


@pytest.mark.parametrize("query", ["blue hair or red hair", "blue or red hair"])
def test_one_of_two_things_is_enough(library, query):
    result = search(library, query)

    either = [library["two words"], library["colours swapped"]]
    assert (sorted(result.ids[:2]), result.complete) == (either, 2)
    assert [(w.tags, w.either) for w in result.words] == [
        (["blue_hair"], False),
        (["red_hair"], True),
    ]
    # Everything else that was asked for must be there as well.
    assert search(library, f"{query}, red eyes").complete == 1
    # Nobody has the other one: what there is still counts.
    assert search(library, "umbrella or 魑魅魍魉").complete == 2


def test_without_something_nobody_knows_is_not_an_answer(library):
    alone = search(library, "没有魑魅魍魉")
    # Every picture would be called right for words that were not understood.
    assert (alone.ids, alone.complete) == ([], 0)
    assert [(w.typed, w.known, w.without) for w in alone.words] == [
        ("魑魅魍魉", False, True)
    ]
    # What was understood still counts.
    assert search(library, "没有雨伞 没有魑魅魍魉").complete == 8
    assert search(library, "雨伞 没有魑魅魍魉").complete == 2


def test_the_part_of_a_sentence_no_list_knows_is_not_dropped_in_silence(
    library, test_db
):
    result = search(library, "女孩在旋转木马旁边看书")

    # 旋转木马 stands between known words; 在 and 旁边 only join.
    assert [(word.typed, word.known) for word in result.words] == [
        ("女孩", True),
        ("旋转木马", False),
        ("看书", True),
    ]
    # A prompt written in Chinese can still have it.
    image_id = test_db.add_image(
        path="/p/z.png", filename="z.png", prompt="女孩坐在旋转木马旁边"
    )
    result = closest_search.rank("旋转木马", [image_id, *library.values()])
    assert (result.ids, result.complete) == ([image_id], 1)


def test_a_known_word_without_a_picture_is_not_called_unknown(library):
    result = search(library, "飞碟")

    assert (result.ids, result.complete) == ([], 0)
    assert result.words == [closest_search.ReadWord("飞碟", [], 0, True)]


def test_only_allowed_pictures_come_back_in_their_own_order_when_equal(library):
    plain, another = library["plain girl"], library["another girl"]

    assert found(library, "女孩", allowed=[another, plain]) == [
        "another girl",
        "plain girl",
    ]
    assert found(library, "女孩", allowed=[plain, another]) == [
        "plain girl",
        "another girl",
    ]
    assert found(library, "女孩", allowed=[]) == []


def test_every_complete_picture_comes_back_and_only_some_of_the_others(library):
    result = search(library, "下雨天 女孩", partly=3)

    assert result.complete == 2
    assert set(result.ids[:2]) == {
        library["umbrella in the rain"],
        library["rain only"],
    }
    assert len(result.ids) == 2 + 3
    assert search(library, "下雨天 女孩", partly=0).ids == result.ids[:2]


def test_a_library_without_the_search_index_gives_the_same_pictures(library, test_db):
    before = [
        found(library, query)
        for query in ("snowboard", "下雨天撑伞的女孩", "blue hair")
    ]
    with test_db.get_db() as conn:
        conn.execute("DROP TABLE prompt_token_vocab_fts")

    after = [
        found(library, query)
        for query in ("snowboard", "下雨天撑伞的女孩", "blue hair")
    ]
    assert after == before


def test_the_plain_tag_is_named_before_its_special_kinds(library, monkeypatch):
    red = {"red_umbrella": EverydayNames("红伞", (), (), ("parasol",))}
    both = {**red, **everyday_names.rows()}
    monkeypatch.setattr(everyday_names, "rows", lambda: both)

    assert search(library, "parasol").words[0].tags == ["umbrella", "red_umbrella"]


@pytest.mark.parametrize(
    "prompt",
    [
        "masterpiece, solo, long hair",
        "2girls, holding hands",
        "She looks out of the window, her hair is wet",
        "an old lady with a cat",
    ],
)
def test_a_prompt_that_speaks_of_somebody_is_no_answer_to_no_humans(picture, prompt):
    somebody = picture("somebody", prompt=prompt)
    scenery = picture("scenery", prompt="mountains, lake, sunrise")
    said = picture("said", prompt="lake, (no_humans:1.2), sunrise")
    talks = picture("talks", prompt="no humans, a dragon, she smiles")

    result = closest_search.rank("no humans", [somebody, scenery, said, talks])

    assert set(result.ids[:2]) == {said, talks}
    assert result.ids[2:] == [scenery]
