"""The copy of the prompt that NovelAI and WebUI hide in the lowest bit of the pixels.

Dropping or rewriting the text of a picture does not touch it, so a "stripped"
or edited picture still told the old prompt to everybody who looks there.
"""

from __future__ import annotations

from typing import Dict

from PIL import Image

from disguise_apng import scrub_hidden_data
from metadata_parser.constants import _MAX_DECOMPRESSED_BYTES, _MAX_PNG_CHUNK_BYTES
from metadata_parser.png_stealth import (
    PNGStealthMetadataError,
    decode_png_stealth_metadata,
    probe_pillow_stealth_signature,
)

_CARRIER_MODES = ("RGB", "RGBA")


def without_hidden_prompt(image: Image.Image) -> Image.Image:
    """The picture without its hidden prompt.

    Only a picture that has a signed carrier is touched (every channel moves
    by at most 1); any other picture keeps its pixels bit for bit.
    """
    if image.mode not in _CARRIER_MODES or probe_pillow_stealth_signature(image) is None:
        return image
    scrubbed = scrub_hidden_data(image)
    return scrubbed if image.mode == "RGBA" else scrubbed.convert(image.mode)


def hidden_text_chunks(image: Image.Image) -> Dict[str, str]:
    """What the pixels say, as the text chunks it is a copy of; empty when there is nothing readable."""
    if image.mode not in _CARRIER_MODES:
        return {}
    signature = probe_pillow_stealth_signature(image)
    if signature is None:
        return {}
    try:
        decoded = decode_png_stealth_metadata(
            image, signature, _MAX_PNG_CHUNK_BYTES, _MAX_DECOMPRESSED_BYTES
        )
    except PNGStealthMetadataError:
        return {}
    return {key: value for key, value in decoded.items() if isinstance(value, str) and value}
