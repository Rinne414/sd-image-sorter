"""BiRefNet: cuts the subject out of a picture (ONNX), for "Remove background" and training masks.

``BiRefNet`` general (ZhengPeng7, MIT) in half precision answers with a soft
alpha of the subject, held things and single hairs included. It was compared
with what the program used before on nineteen pictures of a real library
(2026-12-27, blind vote on nine): first on every one, before Lucida, ToonOut,
SAM 3 and U2Net.

The file is pinned to one commit and verified by SHA-256. It runs in ONNX
Runtime, on the graphics card when about 5.5 GB are free there, else on the
processor.
"""

from __future__ import annotations

import logging
import threading
from pathlib import Path
from typing import Any, Callable, Dict, Optional

import numpy as np
from PIL import Image

import config
import gpu_headroom
import model_external
import pinned_download
from ai_runtime_guard import (
    PRIORITY_INTERACTIVE,
    claim_gpu_residency,
    exclusive_ai_runtime,
    forget_gpu_residency,
)
from onnx_card import is_on_card

logger = logging.getLogger(__name__)

MODEL_ID = "birefnet"
MODEL_NAME = "BiRefNet"
LINK = "https://github.com/ZhengPeng7/BiRefNet"
MODEL_FILE = pinned_download.PinnedFile(
    repo="onnx-community/BiRefNet-ONNX",
    revision="534d3c82d3bb8b2f0867db6dfbc3a525b8e42f67",
    remote_path="onnx/model_fp16.onnx",
    sha256="3654c741eb80bd926ada8fed1713b506ccf8d30eb1f6487e87eb9f234f33df09",
    size_bytes=489_666_272,
)
MODEL_FILENAME = "birefnet-general-fp16.onnx"

INPUT_SIZE = 1024
_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)
# Measured: 5.4 GB with the settings below, 14 GB with ONNX Runtime's own.
_CARD_NEEDS_MB = 5600
_PROCESSOR_THREADS = 4
_EDGE_PIXELS = 1_500_000


class CutoutError(RuntimeError):
    """The subject could not be cut out; the text is for the user."""


class CutoutModelMissing(CutoutError):
    """The model is not downloaded yet."""


_lock = threading.Lock()
_session: Any = None


class _Resident:
    """Lets other models of the graphics card take this one's place, and the other way round."""

    def release(self) -> None:
        release()


_RESIDENT = _Resident()


# ------------------------------------------------------------------- files
def download_megabytes() -> int:
    """Counted as every size in the program is: 1 MB = 1024 x 1024 bytes."""
    return round(MODEL_FILE.size_bytes / (1024 * 1024))


def model_path() -> Path:
    return Path(config.DATA_DIR) / "models" / "birefnet" / MODEL_FILENAME


def file_in_use() -> Path:
    """The program's own file, else a copy from a trusted folder, else the own path."""
    own = model_path()
    if not pinned_download.is_present(own):
        trusted = model_external.usable_path(MODEL_ID)
        if trusted:
            return Path(trusted)
    return own


def is_installed() -> bool:
    return pinned_download.is_present(file_in_use())


def health() -> Dict[str, Any]:
    path = file_in_use()
    installed = pinned_download.is_present(path)
    return {
        "available": installed,
        "model_path": str(path) if installed else None,
        "source": model_external.source_for_path(MODEL_ID, None, str(path))
        if installed
        else None,
        "expected_path": str(model_path()),
        "download_mb": download_megabytes(),
        "message_key": "models.birefnet.ready"
        if installed
        else "models.birefnet.missing",
        "message": "Ready: cuts the subject out of a picture."
        if installed
        else f"Not downloaded yet. Click Prepare / Download (~{download_megabytes()} MB).",
    }


def prepare(download_file: Callable[..., Path]) -> str:
    """Download and verify the file; a verified copy, also a trusted one, is kept."""
    in_use = file_in_use()
    if in_use != model_path():
        return str(in_use)
    path = pinned_download.fetch(
        MODEL_FILE, in_use, download_file, model_name=MODEL_NAME
    )
    release()
    return str(path)


# ----------------------------------------------------------------- session
def _open(path: Path, *, on_card: bool) -> Any:
    import onnxruntime as ort

    if on_card:
        from runtime_env import load_card_libraries

        load_card_libraries()
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2 if on_card else _PROCESSOR_THREADS
    options.add_session_config_entry("session.intra_op.allow_spinning", "0")
    # Its plan for the memory of a run costs another 2.5 GB of the card and no time is won.
    options.enable_mem_pattern = not on_card
    card = (
        "CUDAExecutionProvider",
        {
            "arena_extend_strategy": "kSameAsRequested",
            "cudnn_conv_algo_search": "HEURISTIC",
            "cudnn_conv_use_max_workspace": "0",
        },
    )
    providers = [card, "CPUExecutionProvider"] if on_card else ["CPUExecutionProvider"]
    return ort.InferenceSession(str(path), sess_options=options, providers=providers)


def _open_where_it_fits(path: Path) -> Any:
    from runtime_env import prepare_onnxruntime_environment

    prepare_onnxruntime_environment()
    import onnxruntime as ort

    if "CUDAExecutionProvider" in ort.get_available_providers():
        claim_gpu_residency(_RESIDENT, _RESIDENT.release, label=MODEL_ID)
        # On Windows a full card does not fail, it borrows from the main memory and crawls.
        if gpu_headroom.decide_gpu(MODEL_NAME, _CARD_NEEDS_MB).use_gpu:
            session = _open(path, on_card=True)
            if is_on_card(session):
                return session
        forget_gpu_residency(_RESIDENT)
    return _open(path, on_card=False)


def release() -> None:
    """Give the memory back; the next picture opens the model again."""
    global _session

    _session = None
    forget_gpu_residency(_RESIDENT)


# ----------------------------------------------------------------- picture
def _model_input(rgb: Image.Image) -> np.ndarray:
    small = rgb.resize((INPUT_SIZE, INPUT_SIZE), Image.Resampling.BILINEAR)
    data = np.asarray(small, dtype=np.float32) / 255.0
    return ((data - _MEAN) / _STD).transpose(2, 0, 1)[None].astype(np.float32)


def _run(rgb: Image.Image) -> np.ndarray:
    """The answer of the model as numbers from 0 to 1, 1024 x 1024."""
    global _session

    feeds = _model_input(rgb)
    if _session is None:
        _session = _open_where_it_fits(file_in_use())
    try:
        answer = _session.run(None, {_session.get_inputs()[0].name: feeds})
    except Exception as exc:  # noqa: BLE001 - a card that filled up meanwhile
        if not is_on_card(_session):
            raise
        logger.warning("BiRefNet on the graphics card: %s. The processor does it.", exc)
        release()
        _session = _open(file_in_use(), on_card=False)
        answer = _session.run(None, {_session.get_inputs()[0].name: feeds})
    raw = np.asarray(answer[-1], dtype=np.float32).squeeze()
    if raw.ndim != 2 or not np.isfinite(raw).all():
        raise ValueError(f"unusable answer of shape {raw.shape}")
    return 1.0 / (1.0 + np.exp(-np.clip(raw, -60.0, 60.0)))


def subject_alpha(
    picture: Image.Image, *, priority: int = PRIORITY_INTERACTIVE
) -> Image.Image:
    """How much each pixel belongs to the subject, as a grey picture (white = subject)."""
    if not is_installed():
        raise CutoutModelMissing(
            "The BiRefNet model is not downloaded yet. Prepare it in Model Center "
            f"(~{download_megabytes()} MB). / BiRefNet 模型还没有下载，请在模型中心准备"
            f"（约 {download_megabytes()} MB）。"
        )
    rgb = picture.convert("RGB")
    with exclusive_ai_runtime("birefnet", priority=priority), _lock:
        try:
            alpha = _run(rgb)
        except Exception as exc:
            logger.error("BiRefNet failed: %s", exc, exc_info=True)
            raise CutoutError(
                "The background could not be removed. Prepare BiRefNet again in Model Center if this "
                "stays. / 没能去除背景。如果一直这样，请在模型中心重新准备 BiRefNet。"
            ) from exc
    grey = Image.fromarray(np.rint(alpha * 255.0).astype(np.uint8), mode="L")
    return grey.resize(rgb.size, Image.Resampling.LANCZOS)


def is_empty(alpha: Image.Image) -> bool:
    """Nothing stands out: less than one pixel in a thousand is surely part of a subject."""
    counts = alpha.histogram()
    return sum(counts[128:]) * 1000 < max(1, sum(counts))


def is_everything(alpha: Image.Image) -> bool:
    """Close-ups: the whole picture counts as the subject, so nothing would go."""
    counts = alpha.histogram()
    return sum(counts[:248]) * 1000 < max(1, sum(counts))


def with_strictness(alpha: Image.Image, strictness: Optional[float]) -> Image.Image:
    """0.5 leaves the alpha as it is; higher drops faint edges, lower makes them solid."""
    away = 0.5 if strictness is None else min(1.0, max(0.0, float(strictness)))
    if away == 0.5:
        return alpha
    cut = abs(away - 0.5) * 2 * 0.9 * 255.0
    low, high = (cut, 255.0) if away > 0.5 else (0.0, 255.0 - cut)
    return alpha.point(
        [round(min(1.0, max(0.0, (v - low) / (high - low))) * 255) for v in range(256)]
    )


def _blurred(plane: np.ndarray, radius: int) -> np.ndarray:
    """Mean of the square around each pixel, edges repeated."""
    for axis in (0, 1):
        padded = np.concatenate(
            [
                np.repeat(plane.take([0], axis=axis), radius + 1, axis=axis),
                plane,
                np.repeat(plane.take([-1], axis=axis), radius, axis=axis),
            ],
            axis=axis,
        )
        total = np.cumsum(padded, axis=axis, dtype=np.float64)
        size = 2 * radius + 1
        length = plane.shape[axis]
        upper = total.take(range(size, size + length), axis=axis)
        plane = ((upper - total.take(range(length), axis=axis)) / size).astype(
            np.float32
        )
    return plane


def _edge_colours(
    rgb: Image.Image, alpha: Image.Image
) -> tuple[Image.Image, Image.Image]:
    """What the subject and the background look like around each pixel.

    Both change slowly, so a large picture is looked at in a small copy.
    """
    shrink = min(1.0, (_EDGE_PIXELS / (rgb.width * rgb.height)) ** 0.5)
    size = (max(1, round(rgb.width * shrink)), max(1, round(rgb.height * shrink)))
    image = np.asarray(rgb.resize(size, Image.Resampling.BOX), dtype=np.float32) / 255.0
    a = (
        np.asarray(alpha.resize(size, Image.Resampling.BOX), dtype=np.float32)[
            ..., None
        ]
        / 255.0
    )
    guess = image
    for radius in (45, 3):
        near = _blurred(a, radius)
        front = _blurred(guess * a, radius) / (near + 1e-5)
        back = _blurred(image * (1 - a), radius) / (1 - near + 1e-5)
        guess = np.clip(front + a * (image - a * front - (1 - a) * back), 0, 1)
    pictures = []
    for plane in (front, back):
        small = Image.fromarray(
            np.rint(np.clip(plane, 0, 1) * 255.0).astype(np.uint8), mode="RGB"
        )
        pictures.append(small.resize(rgb.size, Image.Resampling.BILINEAR))
    return pictures[0], pictures[1]


def cut_out(picture: Image.Image, alpha: Image.Image) -> Image.Image:
    """RGBA of the subject. Half see-through edges lose the colour of the old background.

    Fast foreground estimation after Forte (2021, "Approximate Fast Foreground
    Colour Estimation"): without it a dark hair in front of a white wall keeps a
    pale rim on every other background. Solid pixels stay exactly as they are,
    and nothing is left of the background under the empty ones: whoever drops the
    transparency of the file must not get it back.
    """
    rgb = picture.convert("RGB")
    amount = np.asarray(alpha)
    soft = (amount > 0) & (amount < 255)
    result = np.asarray(rgb).copy()
    result[amount == 0] = 0
    if soft.any():
        front, back = (
            np.asarray(p)[soft].astype(np.float32) for p in _edge_colours(rgb, alpha)
        )
        a = amount[soft][:, None].astype(np.float32) / 255.0
        clean = front + a * (
            result[soft].astype(np.float32) - a * front - (1 - a) * back
        )
        result[soft] = np.rint(np.clip(clean, 0, 255)).astype(np.uint8)
    cut = Image.fromarray(result, mode="RGB").convert("RGBA")
    cut.putalpha(alpha)
    return cut
