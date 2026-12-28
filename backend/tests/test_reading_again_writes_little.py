"""Reading a library again writes only what changed, and plain reads write nothing.

A new version of the metadata reader reads every picture again at the first
start. Writing each prompt's words anew kept the database locked for most of
that time, and asking for the libraries, which wrote too, failed with it.
"""

from __future__ import annotations

import sqlite3

import pytest

import database as db
import db_core
import db_libraries
import db_warmup
from library_context import MAIN_LIBRARY_ID

PROMPT = "1girl, red hair, <lora:Ink:0.8>, smile"


def _add(prompt: str, loras: list[str]) -> int:
    db.add_images_batch(
        [
            {
                "path": "/pictures/a.png",
                "filename": "a.png",
                "prompt": prompt,
                "loras": loras,
                "metadata_json": "{}",
            }
        ]
    )
    with db.get_db() as conn:
        return conn.execute("SELECT id FROM images").fetchone()[0]


def _rows(image_id: int) -> dict[str, dict[str, int]]:
    with db.get_db() as conn:
        return {
            table: {
                row[0]: row[1]
                for row in conn.execute(
                    f"SELECT {column}, id FROM {table} WHERE image_id = ?", (image_id,)
                )
            }
            for table, column in (
                ("image_prompt_tokens", "token"),
                ("image_loras", "lora_name"),
            )
        }


def test_a_picture_that_reads_the_same_keeps_its_rows(test_db) -> None:
    image_id = _add(PROMPT, ["Ink"])
    before = _rows(image_id)
    assert {"1girl", "red hair", "smile"} <= set(before["image_prompt_tokens"])
    assert before["image_loras"]

    assert _add(PROMPT, ["Ink"]) == image_id

    assert _rows(image_id) == before


def test_a_changed_prompt_changes_only_its_own_words(test_db) -> None:
    image_id = _add(PROMPT, ["Ink"])
    before = _rows(image_id)

    _add("1girl, blue hair, <lora:Wash:1>, smile", ["Wash"])

    after = _rows(image_id)
    words, had = after["image_prompt_tokens"], before["image_prompt_tokens"]
    assert "blue hair" in words and "red hair" not in words
    assert (words["1girl"], words["smile"]) == (had["1girl"], had["smile"])
    assert {name.lower() for name in after["image_loras"]} == {"wash"}
    with db.get_db() as conn:
        assert conn.execute(
            "SELECT 1 FROM prompt_token_vocab WHERE token = 'blue hair'"
        ).fetchone()


def test_the_libraries_can_be_read_while_somebody_writes(
    test_db, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_libraries.ensure_default_library()
    writer = sqlite3.connect(db.DATABASE_PATH, isolation_level=None)
    connect = db.get_connection

    def impatient() -> sqlite3.Connection:
        conn = connect()
        conn.execute("PRAGMA busy_timeout = 50")
        return conn

    db_core.set_connection_provider(impatient)
    writer.execute("BEGIN IMMEDIATE")
    try:
        assert (
            db_libraries.resolve_active_library_id(MAIN_LIBRARY_ID) == MAIN_LIBRARY_ID
        )
        assert [one["id"] for one in db_libraries.list_libraries()] == [MAIN_LIBRARY_ID]
    finally:
        writer.execute("ROLLBACK")
        writer.close()
        db_core.set_connection_provider(connect)


def test_the_main_library_is_made_again_when_it_is_missing(test_db) -> None:
    with db.get_db() as conn:
        conn.execute("DELETE FROM libraries")
    db_libraries.ensure_default_library()
    assert [one["id"] for one in db_libraries.list_libraries()] == [MAIN_LIBRARY_ID]


def test_the_database_file_is_read_ahead_unless_it_is_too_large(
    tmp_path, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = tmp_path / "images.db"
    path.write_bytes(b"x" * 100_000)
    assert db_warmup.read_ahead(str(path)) == 100_000
    assert db_warmup.read_ahead(str(tmp_path / "none.db")) == 0

    monkeypatch.setattr(
        db_warmup.psutil,
        "virtual_memory",
        lambda: type("Memory", (), {"available": 150_000})(),
    )
    assert db_warmup.read_ahead(str(path)) == 0
