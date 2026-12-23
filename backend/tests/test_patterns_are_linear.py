"""Every text pattern of the backend takes time in step with the length of the text.

Python's ``re`` holds the interpreter while it looks, so one pattern that takes
the square of the length lets a single crafted picture, whose prompt is a
hundred thousand ``<`` or digits, freeze the whole program. The usual shapes:

- ``<[^>]*>``: on ``<<<<`` every ``<`` runs to the end again. Write ``<[^<>]*>``.
- ``[)\\]]+$`` or ``\\s+$``: every place of the run looks for the end. Use ``rstrip``.
- ``\\d+(\\.\\d+)? fps``: every digit begins anew. Write ``(?<!\\d)`` before it.
- ``.+?`` between two runs: the cube of the length.
"""

import ast
import re
import time
from pathlib import Path
from typing import Iterator, NamedTuple

import db_helpers
import log_privacy
from metadata_parser import MetadataParser
from metadata_parser.alt_generators import _dream_prompt

BACKEND = Path(__file__).resolve().parents[1]
# migrations: run once, and a migration that went out is never changed.
_NOT_READ = {"venv", "tests", "migrations", "__pycache__", "node_modules", "data"}
_CALLS = {"compile", "sub", "subn", "search", "match", "fullmatch", "findall", "finditer", "split"}
_FROM_THE_START = {"match", "fullmatch"}
# Reads only the program's own page.
_OWN_TEXT = {"app_static.py"}

_SIGNS = list("1aA \n\t()[]{}<>:,.-_\"'\\/=+*#@&|!?~%;^$") + ["\u4e2d", "\u3042", "\uff0c"]
_SHORT, _LONG = 250, 4000
_SLOW_SECONDS = 0.002
# Sixteen times the text takes a linear pattern 16 times as long, a square one 256 times.
_SLOW_GROWTH = 48


class _Written(NamedTuple):
    where: str
    pattern: re.Pattern[str]
    is_from_the_start: bool


def _flags(call: ast.Call) -> int:
    given = [*call.args[1:], *(k.value for k in call.keywords if k.arg == "flags")]
    names = {name.attr for part in given for name in ast.walk(part) if isinstance(name, ast.Attribute)}
    return sum(int(getattr(re, name)) for name in names if name.isupper() and hasattr(re, name))


def _uses(name: str, source: str) -> set[str]:
    return set(re.findall(rf"\b{re.escape(name)}\.(\w+)\(", source))


def _patterns_of(path: Path) -> Iterator[_Written]:
    source = path.read_text(encoding="utf-8")
    tree = ast.parse(source)
    names = {
        id(node.value): node.targets[0].id
        for node in ast.walk(tree)
        if isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name)
    }
    for call in ast.walk(tree):
        if not (
            isinstance(call, ast.Call)
            and isinstance(call.func, ast.Attribute)
            and call.func.attr in _CALLS
            and isinstance(call.func.value, ast.Name)
            and call.func.value.id in ("re", "_re")
            and call.args
            and isinstance(call.args[0], ast.Constant)
            and isinstance(call.args[0].value, str)
        ):
            continue
        uses = {call.func.attr}
        if uses == {"compile"}:
            uses = _uses(names.get(id(call), ""), source) if id(call) in names else set()
        yield _Written(
            f"{path.relative_to(BACKEND).as_posix()}:{call.lineno}  {call.args[0].value[:100]!r}",
            re.compile(call.args[0].value, _flags(call)),
            bool(uses) and uses <= _FROM_THE_START,
        )


def _texts(pattern: str) -> Iterator[str]:
    """What to repeat: single signs, the words of the pattern, and pairs of its signs."""
    yield from _SIGNS
    yield from sorted(set(re.findall(r"[A-Za-z<\[({:]{2,12}", pattern)))[:20]
    for sign in [sign for sign in _SIGNS if sign in pattern][:8]:
        for other in "1a ,:(":
            if sign != other:
                yield sign + other


def _seconds(written: _Written, text: str) -> float:
    begin = time.perf_counter()
    if written.is_from_the_start:
        written.pattern.match(text)
    else:
        written.pattern.sub("", text)
    return time.perf_counter() - begin


def _slow_text(written: _Written) -> str:
    """A text the pattern is slow on, or nothing."""
    for part in _texts(written.pattern.pattern):
        for end in ("", "!"):
            short, long = ((part * size)[:size] + end for size in (_SHORT, _LONG))
            before = _seconds(written, short)
            if before < _SLOW_SECONDS and _seconds(written, long) < _SLOW_SECONDS:
                continue
            # Measured again, so that a busy machine is not taken for a slow pattern.
            before = min(_seconds(written, short) for _ in range(3))
            if before > _SLOW_SECONDS:
                return f"{part!r} * {_SHORT} + {end!r}"
            after = min(_seconds(written, long) for _ in range(3))
            if after > _SLOW_SECONDS and after > _SLOW_GROWTH * before:
                return f"{part!r} * {_LONG} + {end!r}"
    return ""


def test_every_pattern_takes_time_in_step_with_the_text() -> None:
    files = [
        path
        for path in sorted(BACKEND.rglob("*.py"))
        if not _NOT_READ & set(path.relative_to(BACKEND).parts) and path.name not in _OWN_TEXT
    ]
    written = [one for path in files for one in _patterns_of(path)]
    assert len(written) > 250, "the patterns are no longer found"

    slow = {one.where: text for one in written if (text := _slow_text(one))}

    assert not slow, "slow on a long text:\n" + "\n".join(f"{where}\n    on {text}" for where, text in slow.items())


def test_a_slow_pattern_is_found() -> None:
    for pattern in (r"<[^>]*>", r"[)\]]+$", r"\d+(?:\.\d+)? fps", r"[(\[]+(.+?)(?::\d+)?[)\]]+"):
        assert _slow_text(_Written("", re.compile(pattern), False)), pattern
    assert not _slow_text(_Written("", re.compile(r"[)\]]+$"), True))


def test_a_face_made_of_signs_does_not_swallow_the_words_before_a_lora() -> None:
    pieces = [token for _, token in db_helpers.prompt_pieces("1girl, >_<, smile, red hat, <lora:style_a:0.8>")]

    assert pieces == ["1girl", "> <", "smile", "red hat"]


def test_the_options_of_an_old_dream_text_are_taken_off() -> None:
    assert _dream_prompt('"a cat - side view" -s 50 -S 12345 -W 512 -C 7.0') == "a cat - side view"
    assert _dream_prompt("a cat -s 50") == "a cat"
    assert _dream_prompt("a cat") == "a cat"


def test_the_text_of_an_xmp_packet_is_found() -> None:
    parser = MetadataParser()

    inside = parser._extract_xmp_sd_metadata("<x:xmpmeta><exif:UserComment>a cat Steps: 20</exif:UserComment></x:xmpmeta>")
    as_attribute = parser._extract_xmp_sd_metadata("<rdf:Description sd:parameters='a dog Steps: 20'/>")

    assert inside["parameters"] == "a cat Steps: 20"
    assert as_attribute["parameters"] == "a dog Steps: 20"


def test_an_address_inside_an_address_keeps_no_secret() -> None:
    told = log_privacy.without_secrets("GET https://proxy.example/http://user:pw@host/v1?key=abc and http://http://?token=abc")

    assert told == "GET https://proxy.example/http://***@host/v1?*** and http://http://?***"
