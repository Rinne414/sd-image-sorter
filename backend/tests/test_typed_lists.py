"""A field that takes a list of tags parts it with splitTypedList: at the commas of a Chinese keyboard, too.

Parted only at ``,`` a typed "smile，blush" was written into the captions as one
tag, and a blacklist of such words left nothing out.
"""

import re
import subprocess
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[2] / "frontend" / "js"

# The text of a caption or a prompt, not a list someone typed: it is parted the way it is written out.
WHOLE_TEXTS = {
    "prompt-lab/build.js": ["promptArea.value || '')"],
    "dataset/tags.js": ["ta.value.split(',')"],
    "shell/prompt-helper.js": ["'pl-build-prompt').value.split(',')"],
    "modules/separation-console/render.js": ["tagCount = text.split(',')"],
}
OWN_SPLIT = re.compile(
    r"""[^\s(=]*(?:[vV]alue|Text|Raw|raw|customInput)\b(?: \|\| ''\))?\s*\.split\((?:'[,]'|"[,]"|/\[(?:\\n,|,\\n)\]\+?/)\)"""
)
TYPED = re.compile(
    r"\.value\b|blacklist|customInput|appendText|commonText|commonTags", re.IGNORECASE
)
# The same with the field read a line earlier, or parted at line breaks and the plain comma.
FIELD_SPLIT = re.compile(
    r"""[^\s(=]*\.value\b[^;{}\n]{0,60}(?:;\s*(?:return|const \w+ =)\s+\w+)?\s*\.split\((?:'[,]'|"[,]"|/[^/\n]*,[^/\n]*/)\)"""
)
OTHER_COMMAS = re.compile(r"\\u3001|\u3001")


def _splits():
    for path in sorted(SCRIPTS.rglob("*.js")):
        name = path.relative_to(SCRIPTS).as_posix()
        if name.startswith("lang/"):
            continue
        for found in OWN_SPLIT.finditer(path.read_text(encoding="utf-8")):
            if TYPED.search(found.group(0)):
                yield name, found.group(0)
        for found in FIELD_SPLIT.finditer(path.read_text(encoding="utf-8")):
            if not OTHER_COMMAS.search(found.group(0)):
                yield name, found.group(0)


def test_no_field_parts_a_typed_list_at_the_plain_comma_only():
    wrong = [
        f"{name}: {text}"
        for name, text in _splits()
        if not any(known in text for known in WHOLE_TEXTS.get(name, []))
    ]
    assert not wrong, "use splitTypedList(...) for what someone typed:\n" + "\n".join(
        wrong
    )


def test_words_are_parted_at_every_comma_and_nothing_empty_is_left():
    source = (SCRIPTS / "app" / "constants-prefs.js").read_text(encoding="utf-8")
    function = re.search(
        r"^function splitTypedList\(.*?^}", source, re.DOTALL | re.MULTILINE
    )
    assert function
    script = (
        function.group(0)
        + r"""
const check = (text, wanted) => {
  const got = JSON.stringify(splitTypedList(text));
  if (got !== JSON.stringify(wanted)) throw new Error(`${JSON.stringify(text)}: ${got}`);
};
check('\uff0csmile\uff0c blush\u3001hat,\r\n long hair,,', ['smile', 'blush', 'hat', 'long hair']);
check('\uff0c \u3001,', []);
check(undefined, []);
"""
    )
    subprocess.run(["node", "-e", script], check=True)
