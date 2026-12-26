"""A picture and its captions take one free name together.

Asked to keep same-name files, the export numbered a picture whose name was
taken but refused the whole export when only the caption's name was: a caption
the user had edited in the folder, or ``same.png`` beside ``same.jpg``.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

import pytest
from PIL import Image

pytestmark = pytest.mark.usefixtures("authorize_legacy_dataset_exports")
ROOT = Path(__file__).resolve().parents[2]


def _library_image(folder: Path, name: str, color: int) -> int:
    import database as db

    folder.mkdir(parents=True, exist_ok=True)
    path = folder / name
    Image.new("RGB", (16, 16), color=(color, 2, 3)).save(path)
    image_id = db.add_image(path=str(path), filename=name)
    db.add_tags(image_id, [{"tag": "1girl", "confidence": 0.9}])
    return image_id


def _request(ids, out: Path, **extra) -> dict:
    return {
        "image_ids": ids,
        "output_folder": str(out),
        "naming_pattern": "{filename}",
        "trigger": "",
        "content_mode": "tags",
        "overwrite_policy": "unique",
        **extra,
    }


def _export(client, ids, out: Path, **extra) -> dict:
    answer = client.post("/api/dataset/export", json=_request(ids, out, **extra))
    assert answer.status_code == 200, answer.text
    return answer.json()


def _names(out: Path) -> set[str]:
    return {path.name for path in out.iterdir() if path.name != "export_manifest.json"}


def test_a_caption_the_user_kept_in_the_folder_does_not_stop_the_export(test_client, test_db, tmp_path):
    ids = [_library_image(tmp_path / "src", name, 1) for name in ("a.png", "b.png")]
    out = tmp_path / "out"
    out.mkdir()
    (out / "a.txt").write_text("by hand", encoding="utf-8")

    done = _export(test_client, ids, out)

    assert done["exported"] == 2
    assert _names(out) == {"a.txt", "a_2.png", "a_2.txt", "b.png", "b.txt"}
    assert (out / "a.txt").read_text(encoding="utf-8") == "by hand"


def test_the_check_before_the_export_plans_the_same_names(tmp_path):
    from services.dataset_export.readiness import run_dataset_readiness
    from tests.test_dataset_readiness import _readiness_request

    source = tmp_path / "src" / "a.png"
    source.parent.mkdir()
    Image.new("RGB", (16, 16)).save(source)
    out = tmp_path / "out"
    out.mkdir()
    (out / "a.txt").write_text("by hand", encoding="utf-8")

    report = run_dataset_readiness(
        _readiness_request([str(source)], [], out, {str(source.resolve()): "1girl"}),
        readiness_report_id="names",
        progress_callback=lambda *_: None,
        cancellation_requested=lambda: False,
    )

    assert report.summary.status == "ready"
    pair = report.sample_pairs[0]
    assert (Path(pair.output_image_path).name, Path(pair.output_caption_path).name) == ("a_2.png", "a_2.txt")


@pytest.mark.parametrize("policy", ["unique", "overwrite"])
def test_two_pictures_with_one_name_and_two_kinds_are_both_exported(test_client, test_db, tmp_path, policy):
    ids = [_library_image(tmp_path / "png", "same.png", 1), _library_image(tmp_path / "jpg", "same.jpg", 200)]
    out = tmp_path / "out"

    done = _export(test_client, ids, out, overwrite_policy=policy)

    assert done["exported"] == 2
    assert _names(out) == {"same.png", "same.txt", "same_2.jpg", "same_2.txt"}


def test_skipping_leaves_a_picture_out_whose_caption_is_there_already(test_client, test_db, tmp_path):
    ids = [_library_image(tmp_path / "src", name, 1) for name in ("a.png", "b.png")]
    out = tmp_path / "out"
    out.mkdir()
    (out / "a.txt").write_text("by hand", encoding="utf-8")

    done = _export(test_client, ids, out, overwrite_policy="skip")

    assert (done["exported"], done["skipped"]) == (1, 1)
    assert _names(out) == {"a.txt", "b.png", "b.txt"}
    assert (out / "a.txt").read_text(encoding="utf-8") == "by hand"


def test_a_sentence_file_the_user_kept_moves_the_whole_set_to_the_next_name(test_client, test_db, tmp_path):
    ids = [_library_image(tmp_path / "src", "a.png", 1)]
    out = tmp_path / "out"
    out.mkdir()
    (out / "a_nl.txt").write_text("my sentence", encoding="utf-8")

    done = _export(test_client, ids, out, nl_sidecar=True)

    assert (done["exported"], done["error_count"]) == (1, 0)
    assert _names(out) == {"a_nl.txt", "a_2.png", "a_2.txt", "a_2_nl.txt"}
    assert (out / "a_nl.txt").read_text(encoding="utf-8") == "my sentence"


def test_a_picture_named_like_a_sentence_file_gets_its_own_name(test_client, test_db, tmp_path):
    ids = [_library_image(tmp_path / "src", name, 1) for name in ("a.png", "a_nl.png")]
    out = tmp_path / "out"

    done = _export(test_client, ids, out, nl_sidecar=True)

    assert (done["exported"], done["error_count"]) == (2, 0)
    assert _names(out) == {"a.png", "a.txt", "a_nl.txt", "a_nl_2.png", "a_nl_2.txt", "a_nl_2_nl.txt"}


@pytest.mark.skipif(sys.platform != "win32", reason="only Windows reads A.png and a.png as one file")
@pytest.mark.parametrize("policy", ["unique", "overwrite"])
def test_names_that_differ_only_in_case_do_not_replace_each_other(test_client, test_db, tmp_path, policy):
    ids = [_library_image(tmp_path / "one", "Girl.png", 1), _library_image(tmp_path / "two", "girl.png", 200)]
    out = tmp_path / "out"

    done = _export(test_client, ids, out, overwrite_policy=policy)

    assert done["exported"] == 2
    assert len(_names(out)) == 4
    first = {Image.open(path).getpixel((0, 0))[0] for path in out.glob("*.png")}
    assert first == {1, 200}


def _codes_of_the_check() -> set[str]:
    text = (ROOT / "backend/services/dataset_export/readiness.py").read_text(encoding="utf-8")
    dialect = (ROOT / "backend/services/caption_dialect.py").read_text(encoding="utf-8")
    validation = (ROOT / "backend/services/export_validation.py").read_text(encoding="utf-8")
    codes = set(re.findall(r'\bcode="([a-z_]+)"', text))
    codes |= set(re.findall(r'"([a-z_]+_(?:alias|collision)|unpaired_[a-z]+)"', text))
    codes |= {f"{trainer}_mask_{state}" for trainer in ("anima", "kohya") for state in ("missing", "unreadable")}
    codes |= set(re.findall(r'^CODE_[A-Z_]+ = "([a-z_]+)"', dialect, re.MULTILINE))
    codes |= set(re.findall(r'_hit\("([a-z_]+)"', validation))
    return codes


@pytest.mark.parametrize("language", ["en", "zh-CN"])
def test_every_problem_the_check_can_name_has_words_on_the_page(language):
    pack = (ROOT / f"frontend/js/lang/{language}.js").read_text(encoding="utf-8")
    codes = _codes_of_the_check()
    assert {"source_unreadable", "caption_destination_collision", "caption_dialect_mismatch"} <= codes

    def said(code: str) -> bool:
        return f"'dataset.readinessIssue_{code}':" in pack or f"'exportValidation.{code}':" in pack

    assert sorted(code for code in codes if not said(code)) == []
    problems = codes - set(re.findall(r"'exportValidation\.([a-z_]+)':", pack))
    assert sorted(code for code in problems if f"'dataset.readinessAction_{code}':" not in pack) == []


def test_exporting_again_with_replace_adds_no_further_copies(test_client, test_db, tmp_path):
    ids = [_library_image(tmp_path / "one", "same.png", 1), _library_image(tmp_path / "two", "same.png", 200)]
    out = tmp_path / "out"

    for _ in range(2):
        assert _export(test_client, ids, out, overwrite_policy="overwrite")["exported"] == 2

    assert _names(out) == {"same.png", "same.txt", "same_2.png", "same_2.txt"}
