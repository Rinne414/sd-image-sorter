"""Seeds of 64 bits: found by their exact number, and never a server error.

ComfyUI counts seeds up to 2**64 - 1. SQLite's whole numbers end at 2**63 - 1,
so the filter failed with a server error above that.
"""

from __future__ import annotations

import json

import pytest

import database as db
from services import generator_recipe

SEEDS = {
    "small.png": 314159,
    "beyond_a_browser.png": 7243057331061027841,
    "next_to_it.png": 7243057331061027840,
    "largest.png": 2**64 - 1,
    "next_to_largest.png": 2**64 - 2,
}


@pytest.fixture
def library(test_client, tmp_path):
    for name, seed in SEEDS.items():
        path = tmp_path / name
        path.write_bytes(b"x")
        db.add_image(
            path=str(path),
            filename=name,
            generator="comfyui",
            prompt="umbrella",
            metadata_json=json.dumps(
                {"_parsed": {"generation_params": {"seed": seed, "steps": 28}}},
                separators=(",", ":"),
            ),
        )
    return test_client


@pytest.mark.parametrize(("name", "seed"), SEEDS.items())
def test_a_seed_finds_its_own_picture_only(library, name, seed):
    response = library.get("/api/images", params={"seed": str(seed)})

    assert response.status_code == 200
    assert [image["filename"] for image in response.json()["images"]] == [name]


def test_a_part_of_a_large_seed_finds_nothing(library):
    response = library.get("/api/images", params={"seed": str((2**64 - 1) * 10)})

    assert response.status_code == 200
    assert response.json()["images"] == []


def test_a_number_too_large_for_the_database_is_a_wrong_request(test_client):
    response = test_client.get("/api/image-thumbnail/99999999999999999999")

    assert response.status_code == 400


def test_the_workflow_to_paste_keeps_every_digit():
    workflow = {
        "nodes": [{"id": 3, "type": "KSampler", "widgets_values": [2**64 - 1]}],
        "links": [],
    }

    part = generator_recipe._comfy_part({"workflow": json.dumps(workflow)})

    assert str(2**64 - 1) in part["workflow_text"]
    assert json.loads(part["workflow_text"]) == part["workflow"]
