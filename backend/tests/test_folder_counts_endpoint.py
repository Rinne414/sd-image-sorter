"""GET /api/folders carries each folder's picture count for the sidebar tree.

The tree showed counts on collections and Quick views but none on folders
(blind judges, round 19, 2026-11-09). The endpoint now sends the pictures
directly inside each folder; js/folder-tree.js adds sub-folders up, the same
subtree the recursive folder filter shows.
"""

from __future__ import annotations


def test_folders_endpoint_sends_direct_counts(test_client):
    db = test_client.test_db
    for path in ("/lib/a/x.png", "/lib/a/y.png", "/lib/a/sub/z.png"):
        db.add_image(path=path, filename=path.rsplit("/", 1)[1], metadata_json="{}")

    response = test_client.get("/api/folders")

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["folders"] == ["/lib/a", "/lib/a/sub"]
    assert body["counts"] == {"/lib/a": 2, "/lib/a/sub": 1}
    assert body["all_missing"] is False


def test_folders_endpoint_tells_an_empty_library_from_one_whose_originals_are_away(test_client):
    assert test_client.get("/api/folders").json() == {"folders": [], "counts": {}, "all_missing": False}

    db = test_client.test_db
    away = db.add_image(path="/drive/a/x.png", filename="x.png", metadata_json="{}")
    with db.get_db() as conn:
        conn.execute("UPDATE images SET is_readable = 0 WHERE id = ?", (away,))
    assert test_client.get("/api/folders").json() == {"folders": [], "counts": {}, "all_missing": True}

    # One picture that is there: its folder is the list, and nothing more has to be said.
    db.add_image(path="/here/y.png", filename="y.png", metadata_json="{}")
    assert test_client.get("/api/folders").json() == {"folders": ["/here"], "counts": {"/here": 1}, "all_missing": False}
