"""The anime censor models: the pair that finds the parts, and the face guard's; files, health and setup.

- The pair (``anime_pair.py``): ``01miku/anime-nsfw-segm-yolo26`` (medium)
  draws the parts, ``KiraCensora/censora-yolov-detection-models`` (anime
  YOLO11s) boxes the area around them. The first is saved into the Privacy
  YOLO folder, so the Censor page lists it like any privacy YOLO model; the
  second lies beside it in its own folder and is not offered alone.
- Anime face detector from ``deepghs/anime_face_detection``
  ``face_detect_v1.4_s``, F1 0.95 at confidence 0.307, used by the face guard
  so an automatic mosaic does not land on a face.
- ``deepghs/anime_censor_detection`` is what the card brought before the pair.
  It is still used where it is on the disk, and no longer downloaded.

Every file is an ONNX graph (no code runs when it opens), pinned to a
repository commit and verified by SHA-256, which equals Hugging Face's LFS etag.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Dict, Optional

import config
import model_external
import pinned_download

logger = logging.getLogger(__name__)

FACE_CONFIDENCE = 0.307


@dataclass(frozen=True)
class PinnedFile(pinned_download.PinnedFile):
    key: str = ""
    filename: str = ""


OUTLINE_FILE = PinnedFile(
    key="outline",
    repo="01miku/anime-nsfw-segm-yolo26",
    revision="1697d5d1827b6a818b350b44bf3ec27f08837a2a",
    remote_path="nsfw-anime-medium-x1280.onnx",
    sha256="a12ac5532e93be9dfeb96a77fc3f3647791335c9df0de9a18fcd503f7877a828",
    size_bytes=47_600_269,
    filename="miku_anime_seg_m.onnx",
)
AREA_FILE = PinnedFile(
    key="area",
    repo="KiraCensora/censora-yolov-detection-models",
    revision="5c4484e9b5e648aa0b4ce6729de322fc1f1160cd",
    remote_path="anime-y11s-640-fp16.onnx",
    sha256="a3f3e85afff182b7a4157e1fca37b61e63c7eee315a3f47a9112f2f9919c44c5",
    size_bytes=19_009_889,
    filename="censora_anime_y11s_640.onnx",
)
CENSOR_FILE = PinnedFile(
    key="censor",
    repo="deepghs/anime_censor_detection",
    revision="0cf62fd6b28213b40ae0c0055f92e7ae6a96bdc2",
    remote_path="censor_detect_v1.0_s/model.onnx",
    sha256="2c2524824d7d320c5619a0a73702a2e2186f619067c823d211e94f7cfe489cba",
    size_bytes=44_586_353,
    filename="deepghs_anime_censor_v1.0_s.onnx",
)
FACE_FILE = PinnedFile(
    key="face",
    repo="deepghs/anime_face_detection",
    revision="784dc4c0bb692351ddcdbe6131a050b17d3025d5",
    remote_path="face_detect_v1.4_s/model.onnx",
    sha256="403b5bc93b6ff789b7d183418df4a1364049bac00c24acd927604a7ff6891483",
    size_bytes=44_583_229,
    filename="deepghs_anime_face_v1.4_s.onnx",
)
# What the card downloads: the area model first, so a download that stops leaves no half pair in the list.
DOWNLOADS = (AREA_FILE, OUTLINE_FILE, FACE_FILE)
TOTAL_BYTES = sum(pinned.size_bytes for pinned in DOWNLOADS)


def outline_model_path() -> Path:
    return Path(config.get_yolo_model_dir()) / OUTLINE_FILE.filename


def area_model_path() -> Path:
    return Path(config.DATA_DIR) / "models" / "censor-area" / AREA_FILE.filename


def censor_model_path() -> Path:
    return Path(config.get_yolo_model_dir()) / CENSOR_FILE.filename


def face_model_path() -> Path:
    return Path(config.DATA_DIR) / "models" / "censor-face" / FACE_FILE.filename


def _path_for(key: str) -> Path:
    return {
        "outline": outline_model_path,
        "area": area_model_path,
        "face": face_model_path,
        "censor": censor_model_path,
    }[key]()


def _in_use(key: str) -> Path:
    """The file to read: the program's own, else a trusted copy."""
    return model_external.prefer_own(_path_for(key), "censor-anime", key)


def censor_model_in_use() -> Path:
    return _in_use("censor")


def face_model_in_use() -> Path:
    return _in_use("face")


def key_of(model_path: str) -> Optional[str]:
    """Which of these models a file is: by the program's own file name, or as the trusted copy in use."""
    path = Path(model_path)
    for pinned in (OUTLINE_FILE, AREA_FILE, CENSOR_FILE):
        if path.name == pinned.filename or path == _in_use(pinned.key):
            return pinned.key
    return None


def area_model_for(model_path: Optional[str]) -> Optional[Path]:
    """The area model when ``model_path`` is the outline model and both are here, else None."""
    if not model_path or key_of(model_path) != "outline":
        return None
    area = _in_use("area")
    return area if pinned_download.is_present(area) else None


def pair_path(yolo_dir: Path) -> Optional[str]:
    """The outline model's path, own copy first, while the pair is complete."""
    own = yolo_dir / OUTLINE_FILE.filename
    outline = model_external.prefer_own(own, "censor-anime", "outline")
    if not pinned_download.is_present(outline) or area_model_for(str(outline)) is None:
        return None
    return str(own.resolve() if outline == own else outline)


def health() -> Dict[str, Any]:
    paths = {pinned.key: _in_use(pinned.key) for pinned in DOWNLOADS}
    here = {
        key: path for key, path in paths.items() if pinned_download.is_present(path)
    }
    older = censor_model_in_use()
    has_older = pinned_download.is_present(older)
    if len(here) == len(DOWNLOADS):
        key, message = (
            "models.censorAnime.ready",
            "Anime censor detector and face guard are ready.",
        )
    elif has_older and "outline" not in here:
        key, message = (
            "models.censorAnime.older",
            "The older anime detector is in use. Click Prepare / Download for the pair that finds more (~106 MB).",
        )
    elif here:
        key, message = (
            "models.censorAnime.partial",
            "Only part of the anime censor models is downloaded. Click Prepare / Download to finish.",
        )
    else:
        key, message = (
            "models.censorAnime.missing",
            "Not downloaded yet. Click Prepare / Download (~106 MB).",
        )
    return {
        "available": len(here) == len(DOWNLOADS),
        "outline_model_path": str(here["outline"]) if "outline" in here else None,
        "area_model_path": str(here["area"]) if "area" in here else None,
        "face_model_path": str(here["face"]) if "face" in here else None,
        "older_model_path": str(older) if has_older else None,
        "source": next(
            filter(
                None,
                (
                    model_external.source_for_path("censor-anime", name, str(here[name]))
                    for name in ("outline", "area", "face")
                    if name in here
                ),
            ),
            None,
        ),
        "expected_outline_path": str(outline_model_path()),
        "expected_area_path": str(area_model_path()),
        "expected_face_path": str(face_model_path()),
        "message_key": key,
        "message": message,
    }


def prepare(download_file: Callable[..., Path]) -> Dict[str, str]:
    """Download and verify the files; a verified copy on disk is kept as is."""
    return {
        f"{pinned.key}_model_path": _prepare_one(pinned, download_file)
        for pinned in DOWNLOADS
    }


def _prepare_one(pinned: PinnedFile, download_file: Callable[..., Path]) -> str:
    in_use = _in_use(pinned.key)
    if in_use != _path_for(pinned.key):
        return str(in_use)  # a trusted copy is in use; nothing to download
    return str(
        pinned_download.fetch(
            pinned, in_use, download_file, model_name="Anime censor detector"
        )
    )
