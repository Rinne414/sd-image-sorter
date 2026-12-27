"""Names of series and characters typed into the search, among words that say what is seen."""

from __future__ import annotations

import pytest

import danbooru_catalog
from services import closest_search, tag_suggest_service, word_meanings
from services.library_cast import Cast

HU_TAO = "hu_tao_(genshin_impact)"
FIREFLY = "firefly_(honkai:_star_rail)"
SPARKLE = "sparkle_(honkai:_star_rail)"
ELYSIA = "elysia_(honkai_impact)"
HOSHINO = "hoshino_(blue_archive)"
HOSHINO_IN_SWIMSUIT = "hoshino_(swimsuit)_(blue_archive)"


def nobody_has_it(_tag: str) -> bool:
    return False


@pytest.fixture(autouse=True, scope="module")
def bundled_names():
    """The lists as they ship, loaded fresh and dropped again."""
    tag_suggest_service.reset_cache()
    yield
    tag_suggest_service.reset_cache()


@pytest.fixture
def library(test_db):
    def add(name: str, *tags: str, prompt: str | None = None) -> int:
        image_id = test_db.add_image(
            path=f"/p/{name}.png", filename=f"{name}.png", prompt=prompt
        )
        test_db.add_tags(image_id, [{"tag": tag, "confidence": 0.9} for tag in tags])
        return image_id

    return {
        "hu tao": add("a", "1girl", HU_TAO),
        "firefly": add("b", "1girl", FIREFLY),
        "sparkle": add("c", "1girl", SPARKLE),
        "elysia": add("d", "1girl", ELYSIA),
        "hoshino": add("e", "1girl", HOSHINO),
        "hoshino at the sea": add("f", "1girl", HOSHINO_IN_SWIMSUIT),
        "fireworks": add("g", "1girl", "fireworks", "night"),
        "truck": add("h", "pickup_truck"),
        "at dusk": add("i", "1girl", prompt="1girl, dusk, long shadows"),
        "another asuna": add("j", "1girl", prompt="1girl, yuuki asuna"),
    }


def complete(library: dict, query: str) -> set:
    """The names of the pictures that have everything the search asks for."""
    result = closest_search.rank(query, list(library.values()))
    by_id = {image_id: name for name, image_id in library.items()}
    return {by_id[image_id] for image_id in result.ids[: result.complete]}


def read_as(library: dict, query: str) -> dict:
    words = closest_search.rank(query, list(library.values())).words
    return {word.typed: word.tags for word in words}


@pytest.mark.parametrize(
    "query, whose",
    [
        ("原神", {"hu tao"}),
        ("genshin impact", {"hu tao"}),
        ("genshin", {"hu tao"}),
        ("星穹铁道", {"firefly", "sparkle"}),
        ("honkai: star rail", {"firefly", "sparkle"}),
        # The series and all of its games.
        ("崩坏", {"firefly", "sparkle", "elysia"}),
        ("ブルーアーカイブ", {"hoshino", "hoshino at the sea"}),
    ],
)
def test_the_name_of_a_series_finds_its_characters(library, query, whose):
    assert complete(library, query) == whose


def test_only_the_series_is_named_as_what_was_understood(library):
    assert read_as(library, "原神") == {"原神": ["genshin_impact"]}
    assert read_as(library, "honkai: star rail") == {
        "honkai star rail": ["honkai:_star_rail"]
    }


def test_two_names_of_a_series_find_the_same_pictures(library):
    # The big table also called asuna_(blue_archive)_(cosplay) 蔚蓝档案: any Asuna came.
    everybody = {"hoshino", "hoshino at the sea"}
    assert complete(library, "蔚蓝档案") == everybody
    assert complete(library, "碧蓝档案") == everybody


def test_a_character_is_found_in_every_costume(library):
    assert complete(library, "小鸟游星野") == {"hoshino", "hoshino at the sea"}


@pytest.mark.parametrize("query", ["hu tao", "胡桃", "フータオ"])
def test_a_character_is_found_without_the_series_behind_the_name(library, query):
    assert complete(library, query) == {"hu tao"}


def test_a_character_named_like_a_thing_does_not_take_its_place(library, test_db):
    nobody = test_db.add_image(path="/p/k.png", filename="k.png")
    test_db.add_tags(nobody, [{"tag": "dusk_(arknights)", "confidence": 0.95}])
    library = {**library, "somebody called dusk": nobody}

    assert complete(library, "dusk") == {"at dusk"}
    assert complete(library, "夕") == {"somebody called dusk"}


def test_an_ordinary_word_is_somebody_only_when_nothing_stands_beside_it(library):
    assert complete(library, "花火") == {"fireworks", "sparkle"}
    assert complete(library, "看花火的女孩") == {"fireworks"}
    # 看花 (looking at flowers) and 点烟 (lighting a cigarette) are not in there.
    assert read_as(library, "点烟花的女孩")["烟花"] == ["fireworks"]
    # Beside others that are somebody it is meant again.
    assert read_as(library, "花火和流萤")["花火"] == ["fireworks", SPARKLE]


def test_who_is_not_in_the_library_is_not_replaced_by_what_sounds_alike(library):
    result = closest_search.rank("皮卡丘", list(library.values()))

    # 皮卡 is a pickup truck, but 皮卡丘 is Pikachu.
    assert result.ids == []
    assert [(word.typed, word.known) for word in result.words] == [("皮卡丘", True)]


@pytest.mark.parametrize(
    "typed, plain",
    [
        ("Re:从零开始的异世界生活", "re从零开始的异世界生活"),
        ("re:zero", "re zero"),
        ("Fate/stay night, 1girl", "fate stay night, 1girl"),
        ("steins;gate", "steins gate"),
        ("ラブライブ！サンシャイン！！", "ラブライブサンシャイン！！"),
        # Nobody's name: the marks part what stands beside them.
        ("hat/glasses", "hat/glasses"),
        ("雨伞：红色", "雨伞：红色"),
    ],
)
def test_a_mark_inside_a_name_parts_nothing(typed, plain):
    assert word_meanings.without_marks(typed) == plain


def test_a_title_made_of_ordinary_words_needs_a_picture_that_has_it():
    whole = [("龙与虎", word_meanings.NAME)]

    assert word_meanings.cut("龙与虎", (), lambda tag: tag == "toradora!") == whole
    assert [piece.text for piece in word_meanings.cut("龙与虎", (), nobody_has_it)] == [
        "龙",
        "与",
        "虎",
    ]


def test_an_ordinary_word_in_a_sentence_is_no_title():
    names = {
        piece.text
        for piece in word_meanings.cut("日常的龙", (), nobody_has_it)
        if piece.kind == word_meanings.NAME
    }

    assert names == {"龙"}
    assert word_meanings.exact("日常") == {"nichijou": 0.8}
    assert word_meanings.exact("日常", has_company=True) == {}


@pytest.mark.parametrize(
    "typed, names",
    [
        ("ミク", ["ミク"]),
        ("ミクコスプレ", ["ミク", "コスプレ"]),
        ("ミクの水着", ["ミク", "水着"]),
        # Other words that only begin or end like a name.
        ("ミクロ", []),
        ("プログラム", []),
    ],
)
def test_a_katakana_name_is_not_found_inside_another_word(typed, names):
    pieces = word_meanings.cut(typed)

    assert [p.text for p in pieces if p.kind == word_meanings.NAME] == names


@pytest.mark.parametrize(
    "typed, names",
    [
        ("なのは", ["なのは"]),
        ("なのはのコスプレ", ["なのは", "コスプレ"]),
        ("まどかとほむらの水着", ["まどか", "ほむら", "水着"]),
        # Here the same letters are grammar.
        ("好きなのは猫", ["猫"]),
        ("何なのか", []),
    ],
)
def test_a_short_name_in_hiragana_stands_where_a_name_can_stand(typed, names):
    pieces = word_meanings.cut(typed)

    assert [p.text for p in pieces if p.kind == word_meanings.NAME] == names


def test_who_belongs_to_whom():
    cast = Cast([HU_TAO, FIREFLY, ELYSIA, HOSHINO_IN_SWIMSUIT, "umbrella"])

    assert cast.of("genshin_impact") == [HU_TAO]
    assert cast.of("honkai:_star_rail") == [FIREFLY]
    assert sorted(cast.of("honkai_(series)")) == [ELYSIA, FIREFLY]
    assert cast.of(HOSHINO) == [HOSHINO_IN_SWIMSUIT]
    assert cast.of("umbrella") == cast.of("arknights") == []


def test_a_series_only_the_character_catalog_knows_is_a_series():
    assert danbooru_catalog.is_series("genshin_impact")
    assert not danbooru_catalog.is_series("umbrella")
    assert not danbooru_catalog.is_series(HU_TAO)


def test_what_stands_in_the_bracket_is_no_name_of_a_tag(tmp_path):
    table = tmp_path / "table.csv"
    table.write_text(
        'asuna_(cosplay),"アスナ,asuna（蔚蓝档案）,蔚蓝档案"\n'
        'jade_(gemstone),"翡翠,玉"\n'
        'mirror,"水面（镜子）,镜子"\n',
        encoding="utf-8",
    )

    assert tag_suggest_service._read_zh_names(table) == {
        "asuna_(cosplay)": ["アスナ", "asuna（蔚蓝档案）"],
        "jade_(gemstone)": ["翡翠", "玉"],
        "mirror": ["水面（镜子）", "镜子"],
    }
