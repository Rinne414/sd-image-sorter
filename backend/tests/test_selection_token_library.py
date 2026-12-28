"""A "select all matches" token stands for pictures of the library it was made in.

It holds the filter, not the pictures. A download that asks for its next page,
or a tag edit, move or delete that starts after the person went to another
library, found that library's pictures instead.
"""

from __future__ import annotations

import base64
import json

import database as db
import db_libraries as libdb
import pytest
from fastapi import HTTPException
from library_context import MAIN_LIBRARY_ID, get_current_library_id, in_library
from services.image_service import ImageService
from services.style_vector_service import StyleVectorService
from services.tag_export_service import (
    count_selection_token_ids,
    iter_selection_token_id_chunks,
)


def _insert_image(name: str, library_id: str) -> int:
    with in_library(library_id):
        return int(
            db.add_image(
                path=f"/tmp/{name}",
                filename=name,
                generator="unknown",
                width=64,
                height=64,
                file_size=100,
                is_readable=True,
            )
        )


@pytest.fixture
def two_libraries(test_db):
    libdb.ensure_default_library()
    other = libdb.create_library("Elsewhere")["id"]
    here = sorted(_insert_image(f"token-here-{i}.png", MAIN_LIBRARY_ID) for i in range(3))
    there = sorted(_insert_image(f"token-there-{i}.png", other) for i in range(2))
    return other, here, there


def _flat(chunks) -> list[int]:
    return sorted(image_id for chunk in chunks for image_id in chunk)


READERS = {
    "gallery chunk": lambda token: sorted(ImageService().get_selection_chunk(token)["image_ids"]),
    "delete, move, remove": lambda token: _flat(
        ImageService()._iter_selection_token_snapshot_chunks(token)
    ),
    "tag edits, Smart Tag, captions": lambda token: _flat(
        iter_selection_token_id_chunks(token, snapshot=True)
    ),
    "exports": lambda token: _flat(iter_selection_token_id_chunks(token)),
    "download": lambda token: sorted(
        image["id"]
        for image in ImageService().get_export_selection_data_for_token(token)["images"]
    ),
    "style vectors": lambda token: sorted(StyleVectorService._ids_from_selection_token(token)),
}


@pytest.mark.parametrize("reader", READERS)
def test_a_token_read_in_another_library_finds_the_pictures_it_was_made_for(two_libraries, reader):
    other, here, there = two_libraries
    with in_library(MAIN_LIBRARY_ID):
        token = ImageService().create_selection_token()["selection_token"]
    with in_library(other):
        other_token = ImageService().create_selection_token()["selection_token"]
        assert READERS[reader](token) == here
        assert count_selection_token_ids(token) == 3
        # Reading it does not move the request into that library.
        assert get_current_library_id() == other
    with in_library(MAIN_LIBRARY_ID):
        assert READERS[reader](other_token) == there
        assert count_selection_token_ids(other_token) == 2


def test_the_next_page_of_a_download_comes_from_the_same_library(two_libraries):
    other, here, _there = two_libraries
    with in_library(MAIN_LIBRARY_ID):
        token = ImageService().create_selection_token()["selection_token"]
        first = ImageService().get_export_selection_data_for_token(token, limit=2)
    with in_library(other):
        second = ImageService().get_export_selection_data_for_token(
            token, offset=first["next_offset"], limit=2
        )
    assert sorted(image["id"] for page in (first, second) for image in page["images"]) == here
    assert second["total"] == 3
    assert second["has_more"] is False


def _with_library(token: str, library) -> str:
    payload = json.loads(base64.urlsafe_b64decode(token + "=" * (-len(token) % 4)))
    payload.pop("library", None)
    if library is not None:
        payload["library"] = library
    return base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip("=")


def test_a_token_from_before_reads_the_library_that_is_open(two_libraries):
    other, _here, there = two_libraries
    token = _with_library(ImageService().create_selection_token()["selection_token"], None)
    with in_library(other):
        assert READERS["gallery chunk"](token) == there


def test_a_token_with_a_library_that_is_no_name_is_refused(two_libraries):
    token = _with_library(ImageService().create_selection_token()["selection_token"], 7)
    with pytest.raises(HTTPException) as refused:
        ImageService().get_selection_chunk(token)
    assert refused.value.status_code == 400
