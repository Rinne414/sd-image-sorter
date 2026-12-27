"""A small picture is sent in one piece.

Starlette walks through the body of a StreamingResponse, and a BytesIO gives
its bytes line by line: a thumbnail of 40 KB went out in about 150 pieces with
one thread hop for each, 38 to 101 ms instead of 10.
"""

import re
from pathlib import Path

from PIL import Image

import database as db

BACKEND = Path(__file__).resolve().parents[1]
IN_PIECES = re.compile(r"StreamingResponse\(\s*(?:io\.)?BytesIO\(")


def test_no_answer_wraps_bytes_in_a_stream():
    found = [
        path.relative_to(BACKEND).as_posix()
        for folder in ("routers", "services")
        for path in (BACKEND / folder).rglob("*.py")
        if IN_PIECES.search(path.read_text(encoding="utf-8"))
    ]
    assert found == [], "Use Response(content, media_type=...) for bytes that are in memory already."


def test_a_thumbnail_says_how_long_it_is(test_client, tmp_path):
    path = tmp_path / "one.png"
    Image.effect_noise((600, 400), 90).convert("RGB").save(path)
    image_id = db.add_image(path=str(path), filename=path.name)

    answer = test_client.get(f"/api/image-thumbnail/{image_id}?size=512")

    assert answer.status_code == 200
    assert answer.headers["content-type"] == "image/webp"
    assert int(answer.headers["content-length"]) == len(answer.content)
