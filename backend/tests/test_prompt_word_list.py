"""The list of prompt words names plain words, and counts a picture once for each."""

import database as db


def _add(number, prompt):
    return db.add_image(path=f"/words/{number}.png", filename=f"{number}.png", prompt=prompt)


def _list(**asked):
    found = db.get_all_prompt_tokens(**asked)
    return {one["prompt"]: one["count"] for one in found["prompts"]}, found["total"]


def test_a_word_is_listed_plain_and_every_picture_with_it_counts_once(test_db):
    _add(1, "1.2::smile::, 1girl")
    _add(2, "smile, 1.3::smile::, 1girl")
    _add(3, "1girl\nsmile, fate \\(series\\)")

    words, total = _list()

    assert words == {"1girl": 3, "smile": 3, "fate (series)": 1}
    assert total == 3


def test_pictures_read_before_the_plain_words_were_stored_count_too(test_db):
    kept = {_add(1, "1.2::smile::, year 2026"), _add(2, "smile, 1girl")}
    with db.get_db() as conn:
        conn.execute("DELETE FROM image_prompt_tokens")
        rows = [(image_id, token) for image_id in kept for token in ("1.2::smile::",)]
        conn.executemany("INSERT INTO image_prompt_tokens (image_id, token) VALUES (?, ?)", rows)

    assert _list(search_query="smile") == ({"smile": 2}, 1)


def test_a_search_finds_the_closest_words_first_and_only_words_that_hold_it(test_db):
    _add(1, "evil smile, smile, smiley face\nblue hair")
    _add(2, "evil smile, nagisa \\(blue archive\\)")

    found = db.get_all_prompt_tokens(search_query="smile")
    assert [one["prompt"] for one in found["prompts"]] == ["smile", "smiley face", "evil smile"]
    assert _list(search_query="blue", limit=1) == ({"blue hair": 1}, 2)
    assert _list(search_query="nagisa_\\(blue") == ({"nagisa (blue archive)": 1}, 1)


def test_every_word_of_the_list_finds_as_many_pictures_as_it_says(test_db):
    """The end of a negative weight over several words stood in the list and found nothing."""
    _add(1, "1girl, -2::bad hands, extra fingers::, sky")
    _add(2, "1girl, 1.5::blue hair, extra fingers::, sky")
    _add(3, "-1::hat, scarf, gloves::, 1.2::gloves, boots::")

    words, _total = _list()

    assert words["extra fingers"] == 1
    assert words["gloves"] == 1 and words["boots"] == 1
    for word, count in words.items():
        assert db.get_filtered_image_count(prompt_terms=[word]) == count, word
