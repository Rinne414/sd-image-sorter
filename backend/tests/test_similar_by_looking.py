"""Pictures like a given one or like words, found by the model that looks at the pictures: no similarity index needed."""

from __future__ import annotations

import numpy as np
import pytest
from PIL import Image

import siglip2
import similarity
from db_style_vectors import upsert_style_vector
from services import sight, similarity_service


class _Job:
    """Stands for the job that looks at every picture."""

    def __init__(self, waiting=0):
        self.waiting, self.started = waiting, 0

    def status(self):
        return {"waiting": self.waiting}

    def start(self):
        self.started += 1


@pytest.fixture()
def looking(test_client, monkeypatch):
    """``looking(vectors, waiting)``: pictures the model has seen (None: not yet); answers their ids and the job."""
    db = test_client.test_db
    monkeypatch.setattr(siglip2, "is_installed", lambda: True)
    monkeypatch.setattr(similarity, "_index", similarity.SimilarityIndex(db))
    sight.release()

    def seed(vectors, waiting=0):
        job = _Job(waiting)
        monkeypatch.setattr(similarity_service, "get_sight_index", lambda: job)
        ids = [
            db.add_image(path=f"/tmp/look-{n}.png", filename=f"look-{n}.png", metadata_json="{}")
            for n in range(len(vectors))
        ]
        with db.get_db() as conn:
            for image_id, angle in zip(ids, vectors):
                if angle is None:
                    continue
                conn.execute(
                    "UPDATE images SET content_fingerprint = ? WHERE id = ?", (f"f{image_id}", image_id)
                )
                assert upsert_style_vector(
                    conn.cursor(),
                    image_id=image_id,
                    space=siglip2.SPACE,
                    model_version=siglip2.MODEL_VERSION,
                    content_fingerprint=f"f{image_id}",
                    vector=_vector(angle),
                )
        return ids, job

    yield seed
    sight.release()


def _vector(likeness_to_first):
    vector = np.zeros(siglip2.DIM, dtype=np.float32)
    vector[0], vector[1] = likeness_to_first, np.sqrt(1 - likeness_to_first**2)
    return vector


def _index(test_client, ids):
    """Put these pictures into the similarity index too, all alike."""
    blob = similarity.embedding_to_bytes(np.ones(4, dtype=np.float32))
    with test_client.test_db.get_db() as conn:
        conn.executemany("UPDATE images SET embedding = ? WHERE id = ?", [(blob, i) for i in ids])


def test_without_an_index_the_most_alike_come_first(test_client, looking):
    (own, far, near), job = looking([1.0, 0.7, 0.95])

    body = test_client.get(f"/api/similarity/search/{own}?threshold=0.5").json()

    assert [row["id"] for row in body["results"]] == [near, far]
    assert body["results"][0]["filename"] == "look-2.png"
    assert body["results"][0]["similarity"] == pytest.approx(1 - 1.15 * 0.05, abs=1e-3)
    assert (body["total"], body["has_more"], body["waiting"], job.started) == (2, False, 0, 0)


def test_the_threshold_and_the_pages_work_as_with_the_index(test_client, looking):
    (own, near, middle, _far), _job = looking([1.0, 0.95, 0.9, 0.3])

    first = test_client.get(f"/api/similarity/search/{own}?threshold=0.5&limit=1").json()
    second = test_client.get(f"/api/similarity/search/{own}?threshold=0.5&limit=1&offset=1").json()

    assert ([row["id"] for row in first["results"]], first["has_more"], first["total"]) == ([near], True, 2)
    assert ([row["id"] for row in second["results"]], second["has_more"]) == ([middle], False)


def test_near_gives_the_closest_without_a_threshold(test_client, looking):
    (own, far, near), _job = looking([1.0, 0.1, 0.95])

    body = test_client.get(f"/api/similarity/near/{own}?limit=10").json()

    assert [row["id"] for row in body["results"]] == [near, far]


def test_pictures_not_seen_yet_are_counted_and_the_job_goes_on(test_client, looking):
    (own, _other, _unseen), job = looking([1.0, 0.9, None], waiting=1)

    body = test_client.get(f"/api/similarity/search/{own}").json()

    assert (body["waiting"], job.started) == (1, 1)


def test_a_picture_not_seen_itself_is_looked_at_on_the_spot(test_client, looking, monkeypatch, tmp_path):
    (own, near, far), _job = looking([None, 0.95, 0.7], waiting=1)
    Image.new("RGB", (32, 32), "teal").save(tmp_path / "own.png")
    with test_client.test_db.get_db() as conn:
        conn.execute("UPDATE images SET path = ? WHERE id = ?", (str(tmp_path / "own.png"), own))
    monkeypatch.setattr(
        siglip2.picture_encoder,
        "extract_style_vectors_and_identifications",
        lambda items, **_options: [(_vector(1.0), None) for _item in items],
    )

    body = test_client.get(f"/api/similarity/search/{own}").json()

    assert [row["id"] for row in body["results"]] == [near, far]


def test_an_index_that_holds_more_pictures_answers_as_before(test_client, looking):
    ids, _job = looking([1.0, 0.9, None, None], waiting=2)
    _index(test_client, ids)

    body = test_client.get(f"/api/similarity/search/{ids[0]}").json()

    assert (body["total"], "waiting" in body) == (3, False)


def test_without_the_model_nothing_changes(test_client, looking, monkeypatch):
    (own, _other), _job = looking([1.0, 0.9])
    monkeypatch.setattr(siglip2, "is_installed", lambda: False)

    assert test_client.get(f"/api/similarity/search/{own}").status_code == 409


def test_an_unknown_picture_is_still_not_found(test_client, looking):
    looking([1.0, 0.9])

    assert test_client.get("/api/similarity/search/999999").status_code == 404


# ---- Words, and a picture that is not in the library ----


@pytest.fixture()
def words(monkeypatch):
    """The model reads every text as the direction of the first picture."""
    monkeypatch.setattr(siglip2, "look_for", lambda _text: _vector(1.0))


def _search_words(test_client, **more):
    return test_client.post("/api/similarity/search-text", json={"query": "雨中的女孩", **more})


def test_words_are_answered_without_an_index_and_in_any_language(test_client, looking, words):
    (best, last, second, _unseen), job = looking([1.0, -0.2, 0.6, None], waiting=1)

    body = _search_words(test_client).json()

    # Every picture it has seen, however little it fits; what it has not seen is counted, and the job goes on.
    assert [row["id"] for row in body["results"]] == [best, second, last]
    assert (body["total"], body["waiting"], job.started) == (3, 1, 1)
    assert (body["query"], body["needs_multilingual"]) == ("雨中的女孩", False)


def test_words_come_in_pages(test_client, looking, words):
    (_best, second, _last), _job = looking([1.0, 0.6, 0.1])

    body = _search_words(test_client, limit=1, offset=1).json()

    assert ([row["id"] for row in body["results"]], body["has_more"]) == ([second], True)


def test_words_before_the_first_picture_was_seen(test_client, looking, words):
    _ids, job = looking([None, None], waiting=2)

    response = _search_words(test_client)

    assert response.status_code == 200
    assert (response.json()["results"], response.json()["waiting"], job.started) == ([], 2, 1)


def test_an_index_that_holds_more_answers_words_as_long_as_its_model_is_there(test_client, looking, words, monkeypatch):
    ids, _job = looking([1.0, 0.9, None, None], waiting=2)
    _index(test_client, ids)
    monkeypatch.setattr(similarity, "embed_text", lambda _text: np.ones(4, dtype=np.float32))

    monkeypatch.setattr(similarity_service.SimilarityService, "_is_clip_there", staticmethod(lambda: True))
    assert "waiting" not in _search_words(test_client).json()

    monkeypatch.setattr(similarity_service.SimilarityService, "_is_clip_there", staticmethod(lambda: False))
    assert _search_words(test_client).json()["total"] == 2


def test_a_picture_from_outside_is_compared_without_an_index(test_client, looking, monkeypatch, tmp_path):
    (near, far, _other), _job = looking([0.95, 0.7, 0.1])
    Image.new("RGB", (32, 32), "teal").save(tmp_path / "outside.png")
    monkeypatch.setattr(
        siglip2.picture_encoder,
        "extract_style_vectors_and_identifications",
        lambda items, **_options: [(_vector(1.0), None) for _item in items],
    )

    with open(tmp_path / "outside.png", "rb") as picture:
        body = test_client.post(
            "/api/similarity/search-upload?threshold=0.5", files={"file": ("outside.png", picture, "image/png")}
        ).json()
    broken = test_client.post("/api/similarity/search-upload", files={"file": ("x.png", b"no picture", "image/png")})

    assert ([row["id"] for row in body["results"]], body["waiting"]) == ([near, far], 0)
    assert broken.status_code == 400
