"""English words without their endings, judged by a list of words."""

from __future__ import annotations

import pytest

from services.english_endings import Endings, written

WORDS = """
antenna bikini bird bite blue box breast bus cat child clothes cookie cross dance dress
drink drinking eye fairy fish fishing fly foot fry glass glasses glove hair hold hop horse
hug knife leaf lens lie lily open paint plant pose potato red scar scared shoe short shorts
sit size sky smile stand standing star stare tie toe umbrella watch wave wing witch wolf
woman wrap
""".split()
TAGS = """
antenna bird box breasts bus cat cross dress drink drinking fish fishing glasses gloves
scar scared shoes shorts smile standing star toes umbrella wings witch wolf
""".split()


@pytest.fixture(scope="module")
def endings():
    return Endings(WORDS, TAGS)


@pytest.mark.parametrize(
    "forms, base",
    [
        ("cat cats", "cat"),
        ("dress dresses dressed dressing", "dress"),
        ("box boxes", "box"),
        ("witch witches", "witch"),
        ("bus buses", "bus"),
        ("horse horses", "horse"),
        ("size sizes sized", "size"),
        ("shoe shoes", "shoe"),
        ("toe toes", "toe"),
        ("potato potatoes", "potato"),
        ("fairy fairies", "fairy"),
        ("cookie cookies", "cookie"),
        ("lie lies lied lying", "lie"),
        ("tie ties tied tying", "tie"),
        ("fry fries fried frying", "fry"),
        ("leaf leaves", "leaf"),
        ("knife knives", "knife"),
        ("glove gloves gloved", "glove"),
        ("antenna antennas", "antenna"),
        ("bikini bikinis", "bikini"),
        ("lens lenses", "lens"),
        ("woman women", "woman"),
        ("foot feet", "foot"),
        ("child children", "child"),
        ("clothes clothing", "clothes"),
        ("hold holds holding", "hold"),
        ("hug hugs hugged hugging", "hug"),
        ("wrap wraps wrapped wrapping", "wrap"),
        ("dance dances danced dancing", "dance"),
        ("smile smiles smiling", "smile"),
        ("sit sits sitting", "sit"),
        ("stand stands standing", "stand"),
        ("grey gray", "grey"),
        ("color colour colours coloured colored", "color"),
        ("grayscale greyscale", "greyscal"),
    ],
)
def test_the_forms_of_one_word_are_one(endings, forms, base):
    assert {form: endings.stem(form) for form in forms.split()} == dict.fromkeys(
        forms.split(), base
    )


@pytest.mark.parametrize(
    "one, another",
    [
        ("staring", "star"),
        ("scared", "scar"),
        ("shorts", "short"),
        ("glasses", "glass"),
        ("wings", "winning"),
        ("rating", "rat"),
        ("evening", "even"),
        ("iris", "iri"),
        ("canvas", "canva"),
        # Two tags are two words.
        ("fishing", "fish"),
        ("drinking", "drinks"),
    ],
)
def test_other_words_stay_apart(endings, one, another):
    assert endings.stem(one) != endings.stem(another)


def test_short_words_numbers_and_words_without_a_vowel_stay_whole(endings):
    words = "bed red his yes king ring string spring speed 2020s 1girl".split()

    assert [endings.stem(word) for word in words[:9]] == words[:9]
    assert endings.stem("1girl") == "1girl"


def test_a_word_that_no_list_has_is_cut_the_same_way_every_time(endings):
    forms = "capture captures captured capturing".split()

    assert {endings.stem(form) for form in forms} == {"captur"}


@pytest.mark.parametrize("word", ["cross", "crosses", "wing", "breast", "standing"])
def test_a_tag_is_a_thing_however_many_there_are(endings, word):
    assert endings.is_thing(word)


@pytest.mark.parametrize("word", ["crossed", "stands", "winged", "unheard"])
def test_another_form_is_not_that_thing(endings, word):
    assert not endings.is_thing(word)


@pytest.mark.parametrize(
    "form",
    """fairy fairies dance dancing danced leaf leaves knife knives woman women lying
    grey gray coloured colored captured capturing clothing hugging potatoes""".split(),
)
def test_every_form_holds_one_of_the_written_pieces(endings, form):
    pieces = written(endings.stem(form))

    assert any(piece in form for piece in pieces), pieces
