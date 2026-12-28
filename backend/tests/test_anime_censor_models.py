"""Anime censor + face guard model files: pinned, verified, and never half-installed."""

from __future__ import annotations

import dataclasses
import hashlib
from pathlib import Path

import pytest

import anime_censor_models as models

OLDER_BYTES = b"older-censor-model-bytes"
FILE_BYTES = {
    "outline": b"outline-model-bytes",
    "area": b"area-model-bytes",
    "face": b"face-model-bytes",
}


@pytest.fixture(autouse=True)
def _isolated(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(
        models.config, "get_yolo_model_dir", lambda: str(tmp_path / "yolo")
    )
    monkeypatch.setattr(models.config, "DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setattr(
        models,
        "DOWNLOADS",
        tuple(
            dataclasses.replace(
                pinned, sha256=hashlib.sha256(FILE_BYTES[pinned.key]).hexdigest()
            )
            for pinned in models.DOWNLOADS
        ),
    )
    import pinned_download

    monkeypatch.setattr(
        pinned_download, "get_hf_endpoint_order", lambda **_: ["https://huggingface.co", "https://hf-mirror.com"]
    )


def _downloader(serve):
    calls = []

    def download(url: str, dest: Path, *, timeout: int) -> Path:
        calls.append(url)
        content = serve(url)
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(content)
        return dest

    download.calls = calls
    return download


def _right_bytes(url: str) -> bytes:
    return next(
        FILE_BYTES[pinned.key] for pinned in models.DOWNLOADS if pinned.repo in url
    )


def test_the_files_are_fetched_from_the_pinned_commit_and_placed() -> None:
    download = _downloader(_right_bytes)

    paths = models.prepare(download)

    assert {
        key: Path(paths[f"{key}_model_path"]).read_bytes() for key in FILE_BYTES
    } == FILE_BYTES
    yolo = Path(models.config.get_yolo_model_dir())
    # The list of the Censor page shows that folder: only the model that stands for the pair is in it.
    assert [path.name for path in yolo.iterdir()] == [models.OUTLINE_FILE.filename]
    assert (
        "https://huggingface.co/01miku/anime-nsfw-segm-yolo26/resolve/"
        "1697d5d1827b6a818b350b44bf3ec27f08837a2a/nsfw-anime-medium-x1280.onnx"
        in download.calls
    )
    assert models.health()["available"] is True


def test_a_verified_copy_is_not_downloaded_again() -> None:
    models.prepare(_downloader(_right_bytes))
    again = _downloader(_right_bytes)

    models.prepare(again)

    assert again.calls == []


def test_a_failing_endpoint_falls_back_to_the_mirror() -> None:
    def serve(url: str) -> bytes:
        if url.startswith("https://huggingface.co"):
            raise OSError("connection reset")
        return _right_bytes(url)

    download = _downloader(serve)

    models.prepare(download)

    assert models.health()["available"] is True
    assert sum(url.startswith("https://hf-mirror.com") for url in download.calls) == 3


def test_a_file_with_the_wrong_checksum_is_never_installed() -> None:
    with pytest.raises(RuntimeError, match="checksum mismatch"):
        models.prepare(_downloader(lambda url: b"tampered"))

    assert not models.area_model_path().exists()
    assert not list(models.area_model_path().parent.glob("*.download*"))
    assert models.health()["message_key"] == "models.censorAnime.missing"


def test_health_reports_a_half_finished_download() -> None:
    _place(models.area_model_path())

    health = models.health()

    assert health["available"] is False
    assert health["message_key"] == "models.censorAnime.partial"


def test_who_has_the_older_detector_is_told_that_the_pair_finds_more() -> None:
    _place(models.censor_model_path(), OLDER_BYTES)
    _place(models.face_model_path())

    health = models.health()

    assert health["available"] is False
    assert health["message_key"] == "models.censorAnime.older"


def _place(path: Path, content: bytes = b"model") -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    return path


def _default_name(monkeypatch) -> str:
    import model_health_paths

    monkeypatch.setattr(
        model_health_paths._svc(),
        "get_yolo_model_dir",
        lambda: models.config.get_yolo_model_dir(),
    )
    return Path(model_health_paths.get_default_legacy_model_path()).name


def test_the_pair_is_taken_before_every_other_detector(monkeypatch) -> None:
    yolo = Path(models.config.get_yolo_model_dir())
    _place(yolo / "wenaka_yolov8s-seg.onnx")
    _place(models.censor_model_path())
    _place(models.outline_model_path())
    _place(models.area_model_path())

    assert _default_name(monkeypatch) == models.OUTLINE_FILE.filename


def test_half_a_pair_does_not_push_a_whole_detector_aside(monkeypatch) -> None:
    yolo = Path(models.config.get_yolo_model_dir())
    _place(yolo / "wenaka_yolov8s-seg.onnx")
    _place(models.outline_model_path())

    assert _default_name(monkeypatch) == "wenaka_yolov8s-seg.onnx"


def test_the_outline_model_opens_as_the_pair_and_others_open_alone(monkeypatch) -> None:
    import censor
    from anime_pair import AnimePair

    monkeypatch.setattr(censor.CensorDetector, "load", lambda self, path=None: setattr(self, "session", object()))
    monkeypatch.setattr(censor, "_detector", None)
    outline = str(_place(models.outline_model_path()))
    older = str(_place(models.censor_model_path()))
    _place(models.area_model_path())

    pair = censor.get_detector(outline)
    assert isinstance(pair, AnimePair)
    assert pair.model_path == outline
    # The same one again: nothing is loaded a second time.
    assert censor.get_detector(outline) is pair
    assert isinstance(censor.get_detector(older), censor.CensorDetector)


def test_the_area_model_joins_an_outline_model_that_is_open_already(monkeypatch) -> None:
    import censor
    from anime_pair import AnimePair

    monkeypatch.setattr(censor, "_detector", None)
    monkeypatch.setattr(censor.CensorDetector, "load", lambda self: setattr(self, "session", object()))
    outline = str(_place(models.outline_model_path()))
    alone = censor.get_detector(outline)
    assert isinstance(alone, censor.CensorDetector)
    assert censor.get_detector(outline) is alone

    _place(models.area_model_path())

    assert isinstance(censor.get_detector(outline), AnimePair)


def test_the_anime_detector_is_preferred_over_general_yolo_models(tmp_path: Path, monkeypatch) -> None:
    import model_health_paths

    yolo = Path(models.config.get_yolo_model_dir())
    yolo.mkdir(parents=True, exist_ok=True)
    (yolo / "yolov8s-seg.onnx").write_bytes(b"general")
    models.censor_model_path().write_bytes(OLDER_BYTES)
    monkeypatch.setattr(model_health_paths._svc(), "get_yolo_model_dir", lambda: str(yolo))

    assert Path(model_health_paths.get_default_legacy_model_path()).name == models.CENSOR_FILE.filename
