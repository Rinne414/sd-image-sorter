"""What the server says about this computer has a sentence in both languages."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CODES = re.findall(r'say\(\s*"(\w+)"', (ROOT / "backend/hardware_monitor.py").read_text(encoding="utf-8"))


def test_every_sentence_about_the_computer_has_words():
    assert len(CODES) >= 9
    for lang in ("en", "zh-CN"):
        pack = (ROOT / f"frontend/js/lang/{lang}.js").read_text(encoding="utf-8")
        missing = [code for code in CODES if f"'tagger.computer.{code}'" not in pack]
        assert not missing, (lang, missing)
