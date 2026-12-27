"""SigLIP 2 (base, 224): pictures and words in one space, so words can be compared with pictures.

The everyday-word search reads tags and prompts, and a picture without either is
invisible to it. ``google/siglip2-base-patch16-224`` (Apache-2.0) turns a picture
and a text in a hundred languages into vectors that lie close together when the
picture shows what the text says. On 2,863 real pictures and 620 searches the
right picture came first in 56 % with the words alone and in 73 % with both.

It is optional (about 660 MB, ONNX; the small ``tokenizers`` package comes with it). Two halves:

* ``look_for``: a typed text -> its vector, on the processor;
* ``PictureEncoder``: pictures -> their vectors, on the graphics card when it
  answers right, else on four processor threads. It has the surface of
  ``csd_encoder.CsdEncoder``, so the style-vector job can drive it.

The three files are pinned to one commit and checked by SHA-256. Only the full
picture file is used: the half-precision one answers wrong vectors on the card
without any error.
"""

from __future__ import annotations

import importlib.util
import logging
import threading
from functools import lru_cache
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

import numpy as np

import clip_multilingual
import pinned_download
from ai_runtime_guard import (
    PRIORITY_INTERACTIVE,
    PRIORITY_NORMAL,
    TIER_CPU,
    claim_gpu_residency,
    exclusive_ai_runtime,
    forget_gpu_residency,
)
from gpu_duty_cycle import gpu_duty_cycle

logger = logging.getLogger(__name__)

MODEL_ID = "siglip2"
MODEL_NAME = "Search by what pictures show"
REPO = "onnx-community/siglip2-base-patch16-224-ONNX"
REVISION = "dedd1e35000301332db9d8d769b3c0f9d5af72ad"
LICENSE = "Apache-2.0"
LINK = f"https://huggingface.co/{REPO}"

# The rows of image_style_vectors.
SPACE = "siglip2"
MODEL_VERSION = f"siglip2-base-patch16-224:{REVISION[:12]}"
DIM = 768

INPUT_SIZE = 224
_OUTPUT = "pooler_output"
_THREADS = 4
_TOKENS = 64
_WORD_READER = "tokenizers"
_END = 1
# Letters that are no words fall into many small pieces: "zxqwv" into four.
_FEWEST_LETTERS_PER_PIECE = 2.2
# After that the search answers from the words alone.
_SEARCH_WAITS_SECONDS = 10.0
_SAME_PICTURE = 0.999
_CHECK_VECTOR = Path(__file__).parent / "assets" / "siglip2_check.npy"


def _file(remote_path: str, size_bytes: int, sha256: str) -> pinned_download.PinnedFile:
    return pinned_download.PinnedFile(
        repo=REPO,
        revision=REVISION,
        remote_path=remote_path,
        sha256=sha256,
        size_bytes=size_bytes,
    )


FILES: Dict[str, pinned_download.PinnedFile] = {
    "vision_model.onnx": _file(
        "onnx/vision_model.onnx",
        371_807_752,
        "c0573e3f4140c3a7c4e9cc5912bd6b26a033b46a6a8e8af26cbea262b163bcad",
    ),
    "text_model_int8.onnx": _file(
        "onnx/text_model_int8.onnx",
        283_438_275,
        "3a0603d3a00c05a80a6ded4743c16aaac7b1e62cdcc7e362e7ce418659b96400",
    ),
    "tokenizer.json": _file(
        "tokenizer.json",
        34_363_039,
        "cb9140fae3ac5122c972d37adf83e1248471a38147ad76f8215c8872c6fd8322",
    ),
}


# ------------------------------------------------------------------- files
def download_bytes() -> int:
    return sum(file.size_bytes for file in FILES.values())


def download_megabytes() -> int:
    """Counted as every size in the program is: 1 MB = 1024 x 1024 bytes."""
    return round(download_bytes() / (1024 * 1024))


def models_dir() -> Path:
    """Beside the CLIP models, so it follows the same data folder and overrides."""
    import config

    return Path(config.CLIP_MODEL_DIR) / "siglip2-base-patch16-224"


def is_installed() -> bool:
    """Every file is there with exactly its pinned size, and the package that reads words.

    A cut-off download is not used. The first start of the program installs only
    the core packages, and ``tokenizers`` is not one of them.
    """
    if importlib.util.find_spec(_WORD_READER) is None:
        return False
    root = models_dir()
    try:
        return all(
            (root / name).stat().st_size == file.size_bytes
            for name, file in FILES.items()
        )
    except OSError:
        return False


def health() -> Dict[str, Any]:
    installed = is_installed()
    megabytes = download_megabytes()
    if installed:
        key = "models.siglip2.ready"
        message = (
            "Ready: a search with everyday words also looks at the pictures themselves."
        )
    else:
        key = "models.siglip2.missing"
        message = (
            "Optional, not downloaded yet: a search with everyday words then also looks at the "
            f"pictures themselves, not only at tags and prompts. About {megabytes} MB."
        )
    return {
        "available": installed,
        "model_path": str(models_dir()) if installed else None,
        "expected_path": str(models_dir()),
        "download_mb": megabytes,
        "message_key": key,
        "message": message,
    }


def prepare(download_file: Callable[..., Path]) -> Dict[str, str]:
    """Install what reads words, download and verify the pinned files; verified copies are kept."""
    import optional_dependencies

    optional_dependencies.ensure_imports([_WORD_READER])
    for name, file in FILES.items():
        pinned_download.fetch(
            file, models_dir() / name, download_file, model_name=MODEL_NAME
        )
    release()
    return {"siglip2_path": str(models_dir())}


def _open_session(name: str, *, on_card: bool) -> Any:
    from runtime_env import load_card_libraries, prepare_onnxruntime_environment

    prepare_onnxruntime_environment()
    import onnxruntime as ort

    if on_card:
        load_card_libraries()
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2 if on_card else _THREADS
    options.add_session_config_entry("session.intra_op.allow_spinning", "0")
    card = (
        "CUDAExecutionProvider",
        # Takes what it needs and no more: other programs use the card too.
        {"arena_extend_strategy": "kSameAsRequested"},
    )
    return ort.InferenceSession(
        str(models_dir() / name),
        sess_options=options,
        providers=[card, "CPUExecutionProvider"]
        if on_card
        else ["CPUExecutionProvider"],
    )


def _unit(vectors: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(vectors, axis=-1, keepdims=True)
    return (vectors / np.maximum(norms, 1e-12)).astype(np.float32)


# ------------------------------------------------------------------- words
class _TextEncoder:
    def __init__(self) -> None:
        from tokenizers import Tokenizer

        self._tokenizer = Tokenizer.from_file(str(models_dir() / "tokenizer.json"))
        self._tokenizer.no_padding()
        self._tokenizer.no_truncation()
        self._session = _open_session("text_model_int8.onnx", on_card=False)

    def pieces(self, text: str) -> List[int]:
        """The pieces the model reads ``text`` in; it was trained on lower case."""
        return self._tokenizer.encode(text.lower(), add_special_tokens=False).ids

    def encode(self, pieces: Sequence[int]) -> np.ndarray:
        ids = np.asarray([model_input(pieces)], dtype=np.int64)
        return _unit(self._session.run([_OUTPUT], {"input_ids": ids})[0][0])


def model_input(pieces: Sequence[int]) -> List[int]:
    """Exactly 64 numbers: the pieces, the end mark, zeros."""
    ids = [*pieces[: _TOKENS - 1], _END]
    return ids + [0] * (_TOKENS - len(ids))


def is_made_of_words(text: str, pieces: int) -> bool:
    """False for "zxqwv" or "xq3 zzk": every text has a closest picture, also one that says nothing."""
    if not pieces:
        return False
    if clip_multilingual.needs_multilingual(text):
        return True  # Chinese, Korean, ... : one letter says as much as an English word
    letters = sum(char.isalnum() for char in text)
    return letters >= _FEWEST_LETTERS_PER_PIECE * pieces


_text_encoder: Optional[_TextEncoder] = None
_text_lock = threading.Lock()


@lru_cache(maxsize=32)  # every further page of a search asks for the same words
def look_for(text: str) -> Optional[np.ndarray]:
    """A unit vector to compare the pictures' vectors with; None when ``text`` is no words."""
    global _text_encoder
    # Not the lane of the graphics card: a search must not wait for a tagging run.
    with (
        exclusive_ai_runtime(
            "siglip2-text",
            tier=TIER_CPU,
            priority=PRIORITY_INTERACTIVE,
            timeout=_SEARCH_WAITS_SECONDS,
        ),
        _text_lock,
    ):
        encoder = _text_encoder = _text_encoder or _TextEncoder()
        pieces = encoder.pieces(text)
        return encoder.encode(pieces) if is_made_of_words(text, len(pieces)) else None


# ---------------------------------------------------------------- pictures
def picture_input(image: Any) -> np.ndarray:
    """An RGB picture -> (3, 224, 224) float32 in [-1, 1]; squashed, not cropped."""
    from PIL import Image

    small = image.resize((INPUT_SIZE, INPUT_SIZE), Image.Resampling.BILINEAR)
    data = np.asarray(small, dtype=np.float32).transpose(2, 0, 1)
    return (data / 255 - 0.5) / 0.5


def check_picture() -> np.ndarray:
    """A drawn picture whose vector is known: discs and stripes on a gradient."""
    from PIL import Image

    y, x = np.mgrid[0:INPUT_SIZE, 0:INPUT_SIZE]
    disc = (x - 80) ** 2 + (y - 90) ** 2 < 50**2
    small = (x - 160) ** 2 + (y - 150) ** 2 < 30**2
    stripes = (x + y) // 16 % 2 == 1
    red = np.where(disc, 235, x)
    green = np.where(small, 200, y)
    blue = np.where(stripes, 180, 60)
    drawn = np.stack([red, green, blue], axis=-1).astype(np.uint8)
    return picture_input(Image.fromarray(drawn))


class PictureEncoder:
    """Opens the model on first use and turns pictures into unit vectors."""

    # The style-vector job batches pictures for this model even without an artist answer.
    vector_only_batches = True
    style_vector_model_version = MODEL_VERSION

    def __init__(self) -> None:
        self._session: Any = None
        self.on_card = False

    @property
    def model_loaded(self) -> bool:
        return self._session is not None

    def supports_style_vectors(self) -> bool:
        return self.model_loaded

    def load(self) -> None:
        """Open the model; the lease also keeps two threads from opening it twice."""
        with exclusive_ai_runtime("siglip2-load"):
            if not self.model_loaded and not self._open_on_card():
                self._open_on_processor()

    def release(self) -> None:
        """Give the memory back; the next picture opens the model again."""
        self._session = None
        self.on_card = False
        forget_gpu_residency(self)

    def _open_on_card(self) -> bool:
        """Open it on the graphics card, and keep it there only if it sees what it must see."""
        from runtime_env import prepare_onnxruntime_environment

        prepare_onnxruntime_environment()
        import onnxruntime as ort

        if "CUDAExecutionProvider" not in ort.get_available_providers():
            return False
        claim_gpu_residency(self, self.release, label="siglip2")
        try:
            self._session = _open_session("vision_model.onnx", on_card=True)
            # ONNX Runtime goes on with the processor when it cannot start the card.
            if "CUDAExecutionProvider" in self._session.get_providers():
                seen = self._run(check_picture()[None])[0]
                likeness = float(seen @ _unit(np.load(_CHECK_VECTOR)))
                self.on_card = likeness > _SAME_PICTURE
                if self.on_card:
                    return True
                logger.warning(
                    "SigLIP 2 answers wrong on the graphics card (likeness %.4f): the processor does it",
                    likeness,
                )
        except Exception as exc:  # noqa: BLE001 - a full card; the processor can do it too
            logger.warning("SigLIP 2 does not run on the graphics card: %s", exc)
        self.release()
        return False

    def _open_on_processor(self) -> None:
        self._session = _open_session("vision_model.onnx", on_card=False)
        self.on_card = False

    # The style-vector job calls the next two on its helper threads and its worker.
    @staticmethod
    def prepare_style_input(image: Any) -> np.ndarray:
        return picture_input(image)

    def extract_style_vectors_and_identifications(
        self,
        items: Sequence[Tuple[str, Any]],
        *,
        priority: int = PRIORITY_NORMAL,
        **_artist_options: Any,
    ) -> List[Tuple[np.ndarray, None]]:
        """The vectors of (path, prepared picture) pairs; there is no artist answer."""
        if not items:
            return []
        batch = np.stack([prepared for _path, prepared in items])
        with exclusive_ai_runtime("siglip2-pictures", priority=priority):
            # Another model may have taken the card since the last batch.
            self.load()
            try:
                vectors = self._run(batch)
            except Exception as exc:  # noqa: BLE001 - on the processor it is a real error
                if not self.on_card:
                    raise
                logger.warning("SigLIP 2 leaves the graphics card: %s", exc)
                self.release()
                self._open_on_processor()
                vectors = self._run(batch)
        return [(vector, None) for vector in vectors]

    def _run(self, batch: np.ndarray) -> np.ndarray:
        session = self._session
        with gpu_duty_cycle(self.on_card):
            vectors = session.run([_OUTPUT], {session.get_inputs()[0].name: batch})[0]
        if not np.all(np.isfinite(vectors)):
            raise RuntimeError("SigLIP 2 answered something that is not a number.")
        return _unit(vectors)


picture_encoder = PictureEncoder()


def release_text() -> None:
    """Give the text half's memory back; the next search opens it again."""
    global _text_encoder
    _text_encoder = None
    look_for.cache_clear()


def release() -> None:
    """Drop both halves: their files changed."""
    release_text()
    with exclusive_ai_runtime("siglip2-release"):  # never under a running batch
        picture_encoder.release()
