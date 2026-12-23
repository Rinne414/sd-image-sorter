"""An answer that stopped at the token limit ends in a fragment; the fragment is not saved."""

from __future__ import annotations

import pytest

from vlm_providers.base import VLMConfig, VLMProvider
from vlm_providers.cut_off import without_fragment


def _kept(text: str, output_format: str = "nl_caption"):
    result = without_fragment(VLMProvider(VLMConfig(output_format=output_format)).parse_output(text))
    return result.caption, result.tags


@pytest.mark.parametrize("answer,kept", [
    ("A girl stands in the rain. She holds a red umb", "A girl stands in the rain."),
    ('She says "wait!" Behind her a tram', 'She says "wait!"'),
    ("A poster, 3.5 m wide. It shows v1.0 of the cov", "A poster, 3.5 m wide."),
    ("一个女孩站在雨中。她拿着一把红", "一个女孩站在雨中。"),
    ("雨の中の少女。赤い傘を", "雨の中の少女。"),
    ("A girl stands in the rain.", "A girl stands in the rain."),
    ("A girl with long", ""),
    ("A poster 3.5 m wi", ""),
])
def test_a_description_keeps_its_whole_sentences(answer, kept):
    assert _kept(answer) == (kept, [])


@pytest.mark.parametrize("answer,kept", [
    ("1girl, solo, long h", ["1girl", "solo"]),
    ("1girl, solo, long hair,", ["1girl", "solo", "long hair"]),
    ("1gi", []),
])
def test_a_tag_list_keeps_its_whole_tags(answer, kept):
    assert _kept(answer, "danbooru_tags") == ("", kept)


@pytest.mark.parametrize("answer,caption,tags", [
    ('{"description": "A girl stands. She wears a red dr', "A girl stands.", []),
    ('{"description": "a girl in a red dress", "tags": ["1girl", "so', "a girl in a red dress", ["1girl"]),
    ('{"description": "A girl.", "tags": "1girl, solo, red dr', "A girl.", ["1girl", "solo"]),
    ('```json\n{"description": "A girl.", "ta', "A girl.", []),
])
def test_both_at_once_never_leaves_raw_json_behind(answer, caption, tags):
    assert _kept(answer, "both") == (caption, tags)
