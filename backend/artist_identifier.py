"""
Kaloscope 2.0 artist/style classifier for SD Image Sorter.

Uses the LSNet runtime (https://github.com/spawner1145/comfyui-lsnet) and
Heathcliff02 Kaloscope 2.0 weights (39,261 classes).

A name is written to ``artist`` only at confidence_level ``high``
(>= 0.20 and the caller floor). The threshold slider can only tighten that
floor; lowering it cannot assert a name below 0.20. Low scores return
``artist="undefined"`` and keep the guess in ``candidate_artist``.

Model sources:
- HuggingFace / ModelScope: the pinned Kaloscope 2.0 ids in config.py
- Local: path to the ``.pth`` checkpoint plus ``class_mapping.csv``

Usage:
    from artist_identifier import ArtistIdentifier

    identifier = ArtistIdentifier()
    result = identifier.identify("path/to/image.png")
    # result["artist"] is a name only when result["confidence_level"] == "high"
"""
import logging
import os
import csv
import hashlib
import sys
import threading
import shutil
import tempfile
import urllib.request
import zipfile
from pathlib import Path, PurePosixPath
from typing import Dict, List, Optional, Tuple, Any

import numpy as np
from PIL import Image
from ai_runtime_guard import PRIORITY_NORMAL, exclusive_ai_runtime
from config import (
    ARTIST_MODEL_SOURCE_DEFAULT,
    ARTIST_HF_MODEL_ID,
    ARTIST_MODELSCOPE_MODEL_ID,
    ARTIST_LSNET_CODE_PATH,
    ARTIST_KALOSCOPE_CHECKPOINT,
    ARTIST_KALOSCOPE_CLASS_MAPPING,
    ARTIST_USE_GPU,
    get_artist_model_dir,
)
from model_download_sources import endpoint_label, get_hf_endpoint_order

logger = logging.getLogger("sd-image-sorter.artist")


# ---------------------------------------------------------------------------
# Decomposition re-imports (2026-07).
# artist_identifier stays a FILE facade: tests/test_artist_gpu_toggle.py
# importlib.reload()s THIS module expecting the `from config import ...` block,
# `_model_lock = threading.Lock()`, `_identifier = None`, and the def-time
# default args below to re-execute — a package __init__ reload would not
# cascade into submodules. Every extracted name is re-imported here so
# production readers (routers/artists.py, services/artist_service.py,
# services/model_service.py) and the ~20 monkeypatch call-sites keep resolving
# and patching names on THIS module object; submodules read them back through
# _facade() at call time, so a facade patch is exactly what internal callers
# observe (the section-3 dense facade-patch call graph). Unused-looking imports
# are intentional re-exports (pyproject per-file F401 ignore).
# ---------------------------------------------------------------------------
from artist.assets import (
    ARTIST_NOT_PREPARED_ERROR,
    _ensure_kaloscope_hf_files,
    _ensure_kaloscope_modelscope_files,
    _locate_existing_kaloscope_files,
    prepare_artist_assets,
    require_local_artist_assets,
)
from artist.device import _onnx_providers_for, _resolve_artist_device
from artist.downloads import (
    ARTIST_MODELSCOPE_REVISION,
    _ARTIST_USER_AGENT,
    _artist_override_url,
    _artist_runtime_zip_url,
    _assert_http_download_url,
    _bounded_download_reporthook,
    _candidate_hf_endpoints,
    _copy_existing_tree,
    _download_and_extract_github_zip,
    _fetch_artist_file,
    _hf_download_with_fallback,
    _materialize_existing_file,
    _modelscope_resolve_url,
    _sha256_file,
    _verify_artist_file_digest,
)
from artist.runtime_paths import (
    _ensure_comfyui_lsnet_runtime,
    _get_artist_model_root,
    _has_lsnet_runtime,
    _resolve_lsnet_runtime_path,
)


# Lazy-loaded model
_model = None
_processor = None
_model_lock = threading.Lock()

# ---------------------------------------------------------------------------
# Confidence policy (measured 2026-08-17, n=250 ground-truth images from a
# Danbooru-named library where the filename token is the artist tag, run
# against the shipped Kaloscope 39,261-class weights).
#
#   top-1 >= 0.20 :  66 labels, 92% correct,  6% out-of-vocabulary
#   0.03 .. 0.20  :  79 labels, 28% correct, 65% out-of-vocabulary
#   top-1 <  0.03 : 105 labels,  2% correct, 97% out-of-vocabulary
#
# The top-1 softmax score does rank correct answers above wrong ones
# (Mann-Whitney AUC 0.946), and none of the alternatives measured on the same
# sample beat it: margin top1-top2 0.947, top1/top2 ratio 0.931, top-5 mass
# 0.930, distribution entropy 0.907. But the two distributions overlap across
# almost the entire range (the band [0.009, 0.882] holds 93% of the correct and
# 94% of the wrong answers), so NO threshold cleanly separates them - at 0.30
# precision is still only 96% while 45% of the correct answers are discarded.
#
# Therefore the score is used to TIER the answer, not to decide whether to
# assert one. Only the high tier may be presented (and stored) as an
# identification; the middle tier is an explicitly unconfirmed suggestion; and
# below the floor we say "probably not in this model's vocabulary", which is
# what 97% of those cases actually are.
ARTIST_THRESHOLD_DEFAULT = 0.03
ARTIST_CONFIDENT_THRESHOLD = 0.20

ARTIST_CONFIDENCE_HIGH = "high"
ARTIST_CONFIDENCE_LOW = "low"
ARTIST_CONFIDENCE_NONE = "none"

_model_source = None
ARTIST_LSNET_RUNTIME_REVISION = "416d945e65b81ced93f1e762349d790ca92106b1"
ARTIST_LSNET_RUNTIME_ZIP_URL = (
    f"https://github.com/spawner1145/comfyui-lsnet/archive/{ARTIST_LSNET_RUNTIME_REVISION}.zip"
)
_MAX_ARTIST_RUNTIME_ZIP_ENTRIES = 1024
_MAX_ARTIST_RUNTIME_UNCOMPRESSED_BYTES = 256 * 1024 * 1024
# Ceiling on the COMPRESSED download itself. The two caps above only run after
# the whole response has already been streamed to disk, so without this a
# hostile or misconfigured server could fill the disk before any guard fires.
# The real comfyui-lsnet archive is a couple of MB, so 64 MB is ~30x headroom.
_MAX_ARTIST_RUNTIME_ZIP_BYTES = 64 * 1024 * 1024


def _is_kaloscope_model_id(model_id: Optional[str]) -> bool:
    normalized = str(model_id or "").strip().lower()
    return normalized == "heathcliff01/kaloscope2.0"


def classify_artist_confidence(
    confidence: float,
    *,
    threshold: float = ARTIST_THRESHOLD_DEFAULT,
) -> str:
    """Bucket a top-1 score into the tier the app is allowed to present.

    ``threshold`` is the caller's own floor. It can only tighten the result:
    a caller cannot lower it far enough to have a guess asserted as a fact.
    """
    value = float(confidence or 0.0)
    floor = max(float(threshold or 0.0), 0.0)
    if value >= ARTIST_CONFIDENT_THRESHOLD and value >= floor:
        return ARTIST_CONFIDENCE_HIGH
    if value > 0.0 and value >= floor and value >= ARTIST_THRESHOLD_DEFAULT:
        return ARTIST_CONFIDENCE_LOW
    return ARTIST_CONFIDENCE_NONE


def artist_confidence_advisory(level: str, *, vocabulary_size: int = 0) -> str:
    """Plain-language explanation of what a tier does and does not mean."""
    vocabulary = (
        f"{vocabulary_size:,}-artist vocabulary" if vocabulary_size else "artist vocabulary"
    )
    if level == ARTIST_CONFIDENCE_HIGH:
        return (
            "Confident match. Measured on a ground-truth sample, about 1 in 13 "
            "matches at this confidence is still wrong. / "
            "高置信度匹配。在实测样本中，这一档仍约有 1/13 是错的。"
        )
    if level == ARTIST_CONFIDENCE_LOW:
        return (
            "Unconfirmed suggestion, not an identification. Most results at this "
            f"confidence are wrong, usually because the real artist is not in the "
            f"model's {vocabulary}. Confirm it yourself before trusting it. / "
            "这只是低置信度候选，不是识别结果。这一档大多数是错的，通常是因为真实画师"
            "不在模型的画师词表里。请自行确认后再使用。"
        )
    return (
        f"No match. The artist is probably not in this model's {vocabulary}, so no "
        "name is offered rather than naming the closest wrong one. / "
        "没有匹配。该画师大概率不在此模型的画师词表内，因此不提供任何名字，"
        "而不是给出最接近的错误名字。"
    )


def _normalize_state_dict_keys(state_dict):
    normalized = {}
    for key, value in state_dict.items():
        normalized[key[7:] if key.startswith("module.") else key] = value
    return normalized


def _project_root() -> Path:
    return Path(__file__).resolve().parent.parent


# Pinned SHA-256 digests for downloaded artist model files, keyed by the exact
# repo-relative filename (which embeds the version). A downloaded file whose
# bytes do not match a pinned digest is rejected before it is moved into place.
# Files with no entry here are not yet pinned and download unverified — add a
# digest once you can vouch for the artifact. When bumping a model version, add
# the NEW filename+digest; a stale entry simply stops applying once the version
# in the filename changes, so a legitimate version bump never causes a false
# mismatch (it just falls back to unverified until you pin the new digest).
#
# Each value is a TUPLE of acceptable digests. Some files are served with
# byte-level differences across mirrors even though the content is identical:
# HuggingFace serves class_mapping.csv with CRLF line endings while ModelScope
# serves the same 39,262 rows with LF endings, so both digests are legitimate
# and both must be accepted (a single-digest pin would reject the real
# ModelScope download). The checkpoint is byte-identical across both mirrors.
_EXPECTED_ARTIST_FILE_SHA256: Dict[str, Tuple[str, ...]] = {
    "448-90.13/best_checkpoint.pth": (
        "a86ba2fcf430cbb653ac995f7ab9cce34667434ee084973e19edf431808a32ae",
    ),
    "best_checkpoint.pth": (
        # ModelScope serves the checkpoint at the repo root (flat layout); the
        # bytes are identical to the HuggingFace 448-90.13/ copy.
        "a86ba2fcf430cbb653ac995f7ab9cce34667434ee084973e19edf431808a32ae",
    ),
    "class_mapping.csv": (
        "45aa78dacd9751de1c7a7293237845072c093dc915b72f1d4b5597ea2ff92cd4",  # HuggingFace (CRLF)
        "04cf5686e0802a9d8214090e2285ea6e2722e310fa29ee2789a1acc989f8ca8c",  # ModelScope (LF)
    ),
}

# Style vectors (style map): the 2048-d feature the Kaloscope classifier scores
# from, taken after ``head.bn`` so it is the exact input of the class layer.
STYLE_VECTOR_LAYER = "head.bn"
ARTIST_STYLE_VECTOR_BACKEND_ERROR = (
    "Style vectors need the Kaloscope 2.0 (LSNet) artist model; the loaded "
    "artist model has no feature layer. / 画风向量需要 Kaloscope 2.0 画风识别模型，"
    "当前加载的模型没有特征层。"
)
# A generic torch checkpoint (no class_mapping.csv beside it) opens only with
# the full unpickler, which runs code from the file: allowed inside the
# program's models folders and the trusted model folders only (model_roots).
ARTIST_UNTRUSTED_CHECKPOINT_ERROR = (
    "Local file '{path}' is a PyTorch checkpoint that cannot be loaded in safe "
    "mode, and it is outside the program's models folder and the trusted model "
    "folders. Add its folder as a trusted model folder in Model Center, place "
    "class_mapping.csv beside a Kaloscope .pth, or use an .onnx file. / "
    "这个模型文件需要放进程序的 models 文件夹，或在模型中心把它所在的文件夹加进"
    "信任清单，或在旁边放 class_mapping.csv，或改用 .onnx。"
)


# (resolved path, size, mtime_ns) -> sha256 of a local checkpoint, so the
# 2.8 GB file is hashed once per process, not on every stats/start call.
_local_checkpoint_digests: Dict[Tuple[str, int, int], str] = {}


def _local_checkpoint_digest(model_path: str) -> str:
    """sha256 of a local checkpoint file; ValueError when it is not a readable regular file.

    Regular files only: a FIFO or a device node would make sha256 read forever.
    """
    resolved = Path(os.path.expanduser(str(model_path))).resolve()
    if not resolved.is_file():
        raise ValueError(f"Local model file not found: {model_path}")
    try:
        stat = resolved.stat()
        key = (str(resolved), int(stat.st_size), int(stat.st_mtime_ns))
        digest = _local_checkpoint_digests.get(key)
        if digest is None:
            digest = _sha256_file(resolved)
            _local_checkpoint_digests[key] = digest
    except OSError as exc:
        raise ValueError(f"Local model file could not be read: {model_path} ({exc})") from exc
    return digest


def kaloscope_style_vector_model_version(model_path: Optional[str] = None) -> str:
    """Name the weights + layer a style vector comes from.

    Stored beside every vector so different weights make the old rows "to
    extract" again instead of being mixed with them. A local file is named
    by its digest, not its file name: a local copy of the pinned official
    checkpoint shares the official version, and two different files that
    are both called best_checkpoint.pth do not. A path that is not a
    readable regular file raises ValueError: a name-based version would
    bring the same-name collision back. Pure: never constructs or loads an
    identifier.
    """
    if not model_path:
        return f"kaloscope:{ARTIST_KALOSCOPE_CHECKPOINT}:{STYLE_VECTOR_LAYER}"
    digest = _local_checkpoint_digest(model_path)
    official = _EXPECTED_ARTIST_FILE_SHA256.get(ARTIST_KALOSCOPE_CHECKPOINT, ())
    if digest in official:
        return f"kaloscope:{ARTIST_KALOSCOPE_CHECKPOINT}:{STYLE_VECTOR_LAYER}"
    return f"kaloscope-local:{digest[:16]}:{STYLE_VECTOR_LAYER}"


class ArtistIdentifier:
    """
    Kaloscope 2.0 artist/style classifier (39,261 classes).

    Returns:
    - artist: a real name only when confidence_level is "high"
    - candidate_artist: the best guess when the result is not asserted
    - top_predictions: ranked class scores
    """

    def __init__(
        self,
        model_path: Optional[str] = None,
        model_source: str = ARTIST_MODEL_SOURCE_DEFAULT,
        threshold: float = ARTIST_THRESHOLD_DEFAULT,
        artists_list: Optional[List[str]] = None,
        use_gpu: Optional[bool] = None,
    ):
        """
        Initialize the artist identifier.

        Args:
            model_path: Path to local model file (ONNX or PyTorch)
            model_source: "huggingface", "modelscope", or "local"
            threshold: Extra confidence floor. Can only tighten results.
                A name is asserted only at the high tier (>= 0.20). Lowering
                this cannot mint names below that floor.
            artists_list: Custom list of artist names (optional)
            use_gpu: Use CUDA when available. None falls back to the
                ARTIST_USE_GPU config default. Set False (or
                SD_IMAGE_SORTER_ARTIST_USE_GPU=0) to force CPU on GPU stacks
                that freeze under CUDA load (e.g. NVIDIA + Wayland).
        """
        self.model_path = model_path
        self.model_source = model_source
        self.threshold = threshold
        self.use_gpu = ARTIST_USE_GPU if use_gpu is None else bool(use_gpu)
        if artists_list is None:
            self.artists = ["undefined"]
            self._has_class_mapping = False
        else:
            self.artists = list(artists_list)
            self._has_class_mapping = True
        # True only when a real label source is present (an explicit
        # ``artists_list``, a Kaloscope class_mapping.csv, or a transformers
        # ``id2label``). Local ONNX / generic torch models have no label
        # source, so ``identify`` must NOT map raw class indices onto invented
        # names. See ``identify`` for the refusal path.
        # Lazily built lowercase index over ``artists`` for knows_artist(); the
        # Kaloscope vocabulary is 39,261 entries, so a linear scan per lookup
        # would be wasteful.
        self._artist_lookup: Optional[set] = None
        self._model: Any = None
        self._session: Any = None
        self._processor: Any = None
        self._transform: Any = None
        self._input_size: int = 224
        self._backend: str = "unknown"
        self._load_error: Optional[str] = None

    def _load_class_mapping_csv(self, csv_path: str) -> List[str]:
        artists: List[str] = []
        with open(csv_path, "r", encoding="utf-8-sig", newline="") as handle:
            reader = csv.DictReader(handle)
            if not reader.fieldnames or "class_id" not in reader.fieldnames or "class_name" not in reader.fieldnames:
                raise RuntimeError("Kaloscope class mapping CSV must contain class_id and class_name columns.")

            rows = []
            for row in reader:
                class_id = int(row["class_id"])
                class_name = str(row["class_name"] or "").strip().strip("'").strip('"')
                rows.append((class_id, class_name or f"unknown_{class_id}"))

        rows.sort(key=lambda item: item[0])
        artists = [name for _, name in rows]
        if not artists:
            raise RuntimeError("Kaloscope class mapping CSV is empty.")
        return artists

    def _load_kaloscope_checkpoint_blob(self, checkpoint_path: str):
        import argparse
        import torch

        torch.serialization.add_safe_globals([argparse.Namespace])
        checkpoint = torch.load(checkpoint_path, map_location="cpu", weights_only=True)
        if not isinstance(checkpoint, dict):
            raise RuntimeError("Unexpected Kaloscope checkpoint format.")
        return checkpoint

    def _load_kaloscope_runtime_modules(self):
        runtime_path = _resolve_lsnet_runtime_path()
        if not runtime_path:
            raise RuntimeError(ARTIST_NOT_PREPARED_ERROR)

        if runtime_path not in sys.path:
            sys.path.insert(0, runtime_path)

        try:
            from timm.models import create_model
            from timm.data import resolve_data_config
            from timm.data.transforms_factory import create_transform
            try:
                from lsnet_model import lsnet_artist  # noqa: F401
                runtime_kind = "comfyui-lsnet"
            except ImportError as inner_exc:
                if isinstance(inner_exc, ModuleNotFoundError) and inner_exc.name != "lsnet_model":
                    raise
                from model import lsnet_artist  # noqa: F401
                runtime_kind = "lsnet-test"
        except ModuleNotFoundError as exc:
            if exc.name == "triton":
                raise RuntimeError(
                    "Kaloscope2.0 currently requires the LSNet runtime plus `triton`.\n"
                    "On Windows, install `triton-windows`.\n"
                    "On Linux, install a compatible Triton package for your PyTorch/CUDA stack."
                ) from exc
            # Any other missing module (timm, lsnet runtime peer deps, etc.) must also
            # surface as a clear RuntimeError so callers see a real failure instead of
            # an UnboundLocalError on `runtime_kind` further down.
            raise RuntimeError(
                f"Kaloscope2.0 runtime is missing module {exc.name!r}. "
                "Verify the LSNet runtime checkout and that timm and its peer "
                "dependencies are installed."
            ) from exc
        except ImportError as exc:
            raise RuntimeError(
                "Kaloscope2.0 requires `timm` plus a compatible LSNet runtime repository.\n"
                "Install `timm` and point SD_IMAGE_SORTER_LSNET_CODE_PATH at a comfyui-lsnet or lsnet-test checkout."
            ) from exc

        logger.info("Using %s runtime for Kaloscope", runtime_kind)
        return create_model, resolve_data_config, create_transform

    def _initialize_kaloscope(self, checkpoint_path: str, class_mapping_path: str):
        create_model, resolve_data_config, create_transform = self._load_kaloscope_runtime_modules()
        with exclusive_ai_runtime("artist-kaloscope-load"):
            checkpoint = self._load_kaloscope_checkpoint_blob(checkpoint_path)
        args = checkpoint.get("args")
        model_name = getattr(args, "model", None) or "lsnet_xl_artist_448"
        feature_dim = getattr(args, "feature_dim", None)
        self._input_size = int(getattr(args, "input_size", 448) or 448)

        artists = self._load_class_mapping_csv(class_mapping_path)
        state_dict = checkpoint.get("model_ema") or checkpoint.get("model")
        if state_dict is None:
            raise RuntimeError("Kaloscope checkpoint is missing model weights.")
        state_dict = _normalize_state_dict_keys(state_dict)

        with exclusive_ai_runtime("artist-kaloscope-load"):
            model = create_model(
                model_name,
                pretrained=False,
                num_classes=len(artists),
                feature_dim=feature_dim,
            )
            load_result = model.load_state_dict(state_dict, strict=False)
        unexpected = [key for key in load_result.unexpected_keys if not key.startswith("head_dist")]
        if unexpected:
            logger.warning("Kaloscope unexpected keys ignored: %s", unexpected[:10])
        if load_result.missing_keys:
            logger.warning("Kaloscope missing keys during load: %s", load_result.missing_keys[:10])

        device = _resolve_artist_device(use_gpu=self.use_gpu)
        if not self.use_gpu:
            logger.info("Artist ID running on CPU (use_gpu disabled).")
        with exclusive_ai_runtime("artist-kaloscope-load"):
            model.to(device)
        model.eval()

        data_config = resolve_data_config(
            {"input_size": (3, self._input_size, self._input_size)},
            model=model,
        )
        transform = create_transform(**data_config, is_training=False)

        self._model = model
        self._processor = None
        self._transform = transform
        self.artists = artists
        self._has_class_mapping = True
        self._artist_lookup = None
        self._backend = "kaloscope"
        logger.info("Loaded Kaloscope model '%s' with %d artist classes", model_name, len(self.artists))

    def _has_live_model(self) -> bool:
        return self._model not in (None, "placeholder")

    @property
    def model_loaded(self) -> bool:
        """True once real weights are live (not the leftover placeholder)."""
        return self._has_live_model()

    @property
    def load_error(self) -> Optional[str]:
        """Why the last load() left the model unloaded, if it did."""
        return self._load_error

    def load(self):
        """Load the model (lazy loading)."""
        if self._model == "placeholder":
            self._model = None

        if self._model is not None:
            return

        with _model_lock:
            if self._model is not None:
                return

            if self.model_path and os.path.exists(self.model_path):
                self._load_local_model(self.model_path)
            elif self.model_source == "modelscope":
                self._load_from_modelscope()
            else:
                self._load_from_huggingface()

    def _mark_load_failed(self, error: BaseException | str) -> None:
        """Leave the identifier unloaded so the next load() can retry."""
        self._model = None
        self._session = None
        self._processor = None
        self._transform = None
        self._backend = "unloaded"
        self._load_error = str(error)

    def _resolve_local_class_mapping(self, checkpoint_path: str) -> Optional[str]:
        """Find class_mapping.csv beside a local .pth or one directory up.

        HuggingFace ships ``448-90.13/best_checkpoint.pth`` with the CSV in the
        parent folder. Looking only next to the checkpoint missed it and sent
        the .pth down the ONNX fallback.
        """
        checkpoint = Path(checkpoint_path)
        mapping_name = Path(str(ARTIST_KALOSCOPE_CLASS_MAPPING).replace("\\", "/")).name
        for folder in (checkpoint.parent, checkpoint.parent.parent):
            candidate = folder / mapping_name
            if candidate.is_file():
                return str(candidate.resolve())
        return None

    def _load_generic_torch_checkpoint(self, path: str) -> None:
        import torch

        # Safety-first: weights_only=True uses the restricted unpickler.
        # Only if that fails (pickled config classes) do we fall back to the
        # legacy unsafe full unpickle, with a visible WARNING.
        with exclusive_ai_runtime("artist-torch-load"):
            try:
                loaded = torch.load(path, map_location="cpu", weights_only=True)
            except Exception as safe_exc:
                import model_roots

                if not model_roots.is_under_allowed_model_root(path):
                    raise RuntimeError(
                        ARTIST_UNTRUSTED_CHECKPOINT_ERROR.format(path=path)
                    ) from safe_exc
                logger.warning(
                    "Safe load (weights_only=True) failed for artist model "
                    "%s: %s. Falling back to an UNSAFE full unpickle "
                    "(weights_only=False). This can execute arbitrary code "
                    "if the file is untrusted — only use artist .pth files "
                    "from sources you trust.",
                    path,
                    safe_exc,
                )
                loaded = torch.load(path, map_location="cpu", weights_only=False)
        if not hasattr(loaded, "eval"):
            raise RuntimeError(
                f"Local file '{path}' is a PyTorch checkpoint, not an ONNX model, "
                "and it is not a ready-to-run nn.Module. Place class_mapping.csv "
                "beside or above a Kaloscope .pth, or export an .onnx. / "
                "这是 PyTorch .pth，不是 ONNX。请把 class_mapping.csv 放在 Kaloscope "
                "权重旁边（或上一层），或改用 .onnx。"
            )
        self._model = loaded
        self._model.eval()
        self._backend = "torch-generic"

    def _load_local_model(self, path: str):
        """Load model from local file."""
        try:
            ext = Path(path).suffix.lower()
            if ext == ".onnx":
                import onnxruntime as ort  # type: ignore
                if self.use_gpu:
                    from runtime_env import load_card_libraries

                    load_card_libraries()
                options = ort.SessionOptions()
                options.intra_op_num_threads = 4  # without a number it takes every core of the computer
                with exclusive_ai_runtime("artist-onnx-load"):
                    self._session = ort.InferenceSession(
                        path,
                        sess_options=options,
                        providers=_onnx_providers_for(ort, use_gpu=self.use_gpu),
                    )
                self._model = "onnx"
                self._backend = "onnx"
            elif ext in {".pth", ".pt"}:
                class_mapping_path = self._resolve_local_class_mapping(path)
                if class_mapping_path:
                    self._initialize_kaloscope(path, class_mapping_path)
                else:
                    self._load_generic_torch_checkpoint(path)
            else:
                raise RuntimeError(
                    f"Unsupported local artist model '{path}'. Use a .onnx file, "
                    "or a Kaloscope .pth/.pt with class_mapping.csv beside it."
                )
            self._load_error = None
            logger.info(f"Loaded model from: {path}")
        except Exception as e:
            logger.warning(f"Failed to load model: {e}")
            self._mark_load_failed(e)

    def _load_from_huggingface(self):
        """Load model from HuggingFace."""
        try:
            model_name = ARTIST_HF_MODEL_ID

            logger.info(f"Loading from HuggingFace: {model_name}")
            if _is_kaloscope_model_id(model_name):
                local = require_local_artist_assets()
                checkpoint_path = local["checkpoint_path"]
                class_mapping_path = local["class_mapping_path"]
                self._initialize_kaloscope(checkpoint_path, class_mapping_path)
            else:
                from transformers import AutoImageProcessor, AutoModelForImageClassification

                with exclusive_ai_runtime("artist-transformers-load"):
                    self._processor = AutoImageProcessor.from_pretrained(model_name)
                    self._model = AutoModelForImageClassification.from_pretrained(model_name)
                self._model.eval()
                self._backend = "transformers"

                if hasattr(self._model.config, 'id2label'):
                    self.artists = [self._model.config.id2label.get(i, f"unknown_{i}")
                                   for i in range(len(self._model.config.id2label))]
                    self._has_class_mapping = True
                    self._artist_lookup = None

                logger.info(f"Loaded model with {len(self.artists)} styles")
            self._load_error = None
        except Exception as e:
            logger.warning(f"HuggingFace load failed: {e}")
            self._mark_load_failed(e)

    def _load_from_modelscope(self):
        """Load model from ModelScope."""
        try:
            logger.info("Loading from ModelScope")
            local = require_local_artist_assets()
            self._initialize_kaloscope(local["checkpoint_path"], local["class_mapping_path"])
            self._load_error = None
        except Exception as e:
            logger.warning(f"ModelScope load failed: {e}")
            self._mark_load_failed(e)

    def identify(
        self,
        image_path: str,
        top_k: int = 5,
        priority: int = PRIORITY_NORMAL,
    ) -> Dict[str, Any]:
        """Identify an artist using this instance's configured threshold."""
        return self.identify_with_threshold(
            image_path=image_path,
            top_k=top_k,
            threshold=self.threshold,
            priority=priority,
        )

    def identify_with_threshold(
        self,
        image_path: str,
        top_k: int,
        threshold: float,
        priority: int = PRIORITY_NORMAL,
    ) -> Dict[str, Any]:
        """
        Identify the artist/style of an image with a request-local threshold.

        Args:
            image_path: Path to the image file
            top_k: Number of top predictions to return
            threshold: Minimum confidence for assigning the top artist
            priority: AI-runtime admission lane. Supplied by the caller because
                this method serves both the single-image identify endpoint and
                ``run_batch_identification``, which loops it over a selection.

        Returns:
            {
                "artist": str,  # the identified artist, or "undefined"
                "confidence": float,
                "confidence_level": "high" | "low" | "none",
                "candidate_artist": str | None,  # best guess when not asserted
                "out_of_vocabulary_likely": bool,
                "vocabulary_size": int,
                "advisory": str,
                "top_predictions": [{"artist": str, "confidence": float}, ...],
                "model_loaded": bool,
            }

        ``artist`` is only ever a real name in the "high" tier. Everything below
        it comes back as ``"undefined"`` with the guess carried separately in
        ``candidate_artist``, so a suggestion is never mistaken for a fact by a
        caller that only reads ``artist``.
        """
        self.load()

        result = self._new_identification_result()

        if not self._has_live_model():
            result["error"] = (
                self._load_error
                or ARTIST_NOT_PREPARED_ERROR
            )
            return result

        try:
            # Load and preprocess image
            with Image.open(image_path) as source_image:
                image = source_image.convert("RGB")

            if self._session is not None:
                # ONNX inference
                predictions = self._run_onnx(image, priority)
            elif self._backend == "kaloscope":
                predictions = self._run_kaloscope(image, priority)
            else:
                # PyTorch/Transformers inference
                predictions = self._run_torch_classifier(image, priority)

            self._result_from_probs(result, predictions, top_k, threshold)

        except Exception as e:
            logger.error(f"Error identifying {image_path}: {e}")
            result["error"] = str(e)

        return result

    def _new_identification_result(self) -> Dict[str, Any]:
        """The answer skeleton every identification starts from."""
        result: Dict[str, Any] = {
            "artist": "undefined",
            "confidence": 0.0,
            "top_predictions": [],
            "model_loaded": self._has_live_model(),
            "confidence_level": ARTIST_CONFIDENCE_NONE,
            "candidate_artist": None,
            "out_of_vocabulary_likely": False,
            "vocabulary_size": self.vocabulary_size,
            "advisory": "",
        }
        return result

    def _result_from_probs(
        self,
        result: Dict[str, Any],
        predictions: np.ndarray,
        top_k: int,
        threshold: float,
    ) -> Dict[str, Any]:
        """Fill ``result`` from class probabilities: top_k names, then the
        confidence tier. Shared by identify_with_threshold and the style
        index's one-forward path, so both entrances tier alike.
        """
        # Get top predictions
        top_indices = np.argsort(predictions)[::-1][:top_k]

        for raw_idx in top_indices:
            idx = int(raw_idx)
            if self._has_class_mapping and idx < len(self.artists):
                artist_name = self.artists[idx]
            else:
                # No real label source (e.g. a local ONNX / generic torch
                # model without a class_mapping.csv or embedded id2label).
                # Surface the raw class index instead of inventing a name.
                artist_name = f"class_{idx}"
            confidence = float(predictions[idx])
            result["top_predictions"].append({
                "artist": artist_name,
                "confidence": round(confidence, 4),
            })

        if not self._has_class_mapping:
            # Refuse to label: raw class indices are not artist names, so we
            # must not pass the top prediction off as an identified artist.
            top_conf = (
                float(result["top_predictions"][0]["confidence"])
                if result["top_predictions"]
                else 0.0
            )
            result["artist"] = "undefined"
            result["confidence"] = top_conf
            result["error"] = (
                "No artist label mapping found for this local model "
                "(expected a class_mapping.csv beside the model file, or an "
                "embedded id2label). Predictions are raw class indices, not "
                "artist names. / "
                "此本地模型未找到画师标签映射（需在模型文件旁放置 "
                "class_mapping.csv，或模型自带 id2label）。下面是原始类别索引，"
                "并非真实画师名。"
            )
            return result

        # Tier the answer instead of asserting whatever clears a threshold.
        if result["top_predictions"]:
            top = result["top_predictions"][0]
            confidence = float(top["confidence"])
            level = classify_artist_confidence(confidence, threshold=threshold)
            result["confidence"] = confidence
            result["confidence_level"] = level
            result["artist"] = (
                top["artist"] if level == ARTIST_CONFIDENCE_HIGH else "undefined"
            )
            # Below the floor the top-1 is right ~2% of the time, so naming
            # it is worse than saying nothing; the raw ranking stays in
            # top_predictions for anyone who explicitly wants to inspect it.
            result["candidate_artist"] = (
                top["artist"] if level != ARTIST_CONFIDENCE_NONE else None
            )
            result["out_of_vocabulary_likely"] = level != ARTIST_CONFIDENCE_HIGH
            result["advisory"] = artist_confidence_advisory(
                level, vocabulary_size=result["vocabulary_size"]
            )
        return result

    def _run_onnx(
        self, image: Image.Image, priority: int = PRIORITY_NORMAL
    ) -> np.ndarray:
        """Run inference with ONNX model."""
        # Preprocess image
        img_resized = image.resize((224, 224))
        img_array = np.array(img_resized).astype(np.float32) / 255.0
        img_array = np.transpose(img_array, (2, 0, 1))
        img_array = np.expand_dims(img_array, 0)

        # Get input name
        assert self._session is not None
        input_name = self._session.get_inputs()[0].name

        # Run inference
        with exclusive_ai_runtime("artist-onnx-inference", priority=priority):
            outputs = self._session.run(None, {input_name: img_array})

        # Apply softmax
        logits = outputs[0][0]
        exp_logits = np.exp(logits - np.max(logits))
        return exp_logits / np.sum(exp_logits)

    def _run_kaloscope(
        self, image: Image.Image, priority: int = PRIORITY_NORMAL
    ) -> np.ndarray:
        """Run inference with the LSNet/Kaloscope classifier."""
        import torch

        if self._transform is None:
            raise RuntimeError("Kaloscope transform pipeline is not initialized.")

        tensor = self._transform(image).unsqueeze(0)
        assert self._model is not None
        device = next(self._model.parameters()).device
        with torch.no_grad(), exclusive_ai_runtime(
            "artist-kaloscope-inference", priority=priority
        ):
            logits = self._model(tensor.to(device))
            if isinstance(logits, tuple):
                logits = logits[0]
            logits = logits[0]

        probs = torch.nn.functional.softmax(logits, dim=0)
        return probs.detach().cpu().numpy()

    def _run_kaloscope_style_vector(
        self, image: Image.Image, priority: int = PRIORITY_NORMAL
    ) -> np.ndarray:
        """Return the head-BN feature vector the Kaloscope classifier scores from.

        Sibling of ``_run_kaloscope``: same transform, device and runtime
        lane, but asks LSNetArtist for ``return_features=True`` (the 2048-d
        projection output) and passes it through ``head.bn`` instead of the
        class layer. Any other backend refuses: there is no feature layer to
        read, and an empty answer would silently poison the style map.
        """
        import torch

        model = self._model
        head_bn = getattr(getattr(model, "head", None), "bn", None)
        if self._backend != "kaloscope" or self._transform is None or head_bn is None:
            raise RuntimeError(ARTIST_STYLE_VECTOR_BACKEND_ERROR)

        tensor = self._transform(image).unsqueeze(0)
        device = next(model.parameters()).device
        with torch.no_grad(), exclusive_ai_runtime(
            "artist-kaloscope-style-vector", priority=priority
        ):
            features = model(tensor.to(device), return_features=True)
            if isinstance(features, tuple):
                features = features[0]
            normalized = head_bn(features)

        vector = normalized[0].detach().float().cpu().numpy().astype(np.float32, copy=False)
        if vector.ndim != 1 or vector.size == 0:
            raise RuntimeError(ARTIST_STYLE_VECTOR_BACKEND_ERROR)
        return vector

    def extract_style_vector(
        self, image_path: str, priority: int = PRIORITY_NORMAL
    ) -> np.ndarray:
        """Style vector (float32, 2048-d for Kaloscope 2.0) of one image file."""
        self.load()
        if not self._has_live_model():
            raise RuntimeError(self._load_error or ARTIST_NOT_PREPARED_ERROR)
        with Image.open(image_path) as source_image:
            image = source_image.convert("RGB")
        return self._run_kaloscope_style_vector(image, priority)

    def extract_style_vector_and_identification(
        self,
        image_path: str,
        *,
        top_k: int = 5,
        threshold: float = ARTIST_THRESHOLD_DEFAULT,
        priority: int = PRIORITY_NORMAL,
    ) -> Tuple[np.ndarray, Dict[str, Any]]:
        """The style vector AND the artist answer of one picture from ONE forward.

        Kaloscope's head is ``BN_Linear(bn, l)``: the class logits are exactly
        ``head.l`` applied to the head-BN features the style vector already is,
        so the style index gets the Style Finder's answer for free. The answer
        is built by the same ``_result_from_probs`` as identify_with_threshold.
        """
        import torch

        self.load()
        if not self._has_live_model():
            raise RuntimeError(self._load_error or ARTIST_NOT_PREPARED_ERROR)
        head_l = getattr(getattr(self._model, "head", None), "l", None)
        if head_l is None:
            raise RuntimeError(ARTIST_STYLE_VECTOR_BACKEND_ERROR)
        with Image.open(image_path) as source_image:
            image = source_image.convert("RGB")
        vector = self._run_kaloscope_style_vector(image, priority)
        if getattr(self._model, "distillation", False):
            # A distillation head scores from more than head.l(bn(features)):
            # take the classifier's own forward rather than guess its wiring.
            probs = self._run_kaloscope(image, priority)
        else:
            device = next(self._model.parameters()).device
            with torch.no_grad(), exclusive_ai_runtime(
                "artist-kaloscope-head", priority=priority
            ):
                logits = head_l(torch.from_numpy(vector).to(device).unsqueeze(0))[0]
                probs = (
                    torch.nn.functional.softmax(logits.float(), dim=0)
                    .detach()
                    .cpu()
                    .numpy()
                )
        result = self._new_identification_result()
        self._result_from_probs(result, probs, top_k, threshold)
        return vector, result

    def prepare_style_input(self, image: Image.Image):
        """The model's input tensor for one decoded picture (the same
        transform the forward paths apply), so a caller can do this CPU
        work on its own threads and hand the batch method tensors."""
        self.load()
        if self._backend != "kaloscope" or self._transform is None:
            raise RuntimeError(ARTIST_STYLE_VECTOR_BACKEND_ERROR)
        return self._transform(image)

    def extract_style_vectors_and_identifications(
        self,
        items,
        *,
        top_k: int = 5,
        threshold: float = ARTIST_THRESHOLD_DEFAULT,
        priority: int = PRIORITY_NORMAL,
    ) -> List[Tuple[np.ndarray, Dict[str, Any]]]:
        """extract_style_vector_and_identification for a batch of pictures:
        ONE forward for all of them.

        ``items`` are (path, input) pairs where the input is a decoded PIL
        image or the tensor ``prepare_style_input`` made from it (the path
        only names the picture in errors). Eval-mode BatchNorm scores every
        sample on its own, so the vectors and answers equal the
        single-picture path's (the style index checks this against the real
        model). A distillation head takes the single-picture path per item;
        an empty batch answers [].
        """
        import torch

        self.load()
        if not self._has_live_model():
            raise RuntimeError(self._load_error or ARTIST_NOT_PREPARED_ERROR)
        model = self._model
        head = getattr(model, "head", None)
        head_bn = getattr(head, "bn", None)
        head_l = getattr(head, "l", None)
        if (
            self._backend != "kaloscope"
            or self._transform is None
            or head_bn is None
            or head_l is None
        ):
            raise RuntimeError(ARTIST_STYLE_VECTOR_BACKEND_ERROR)
        items = list(items)
        if not items:
            return []
        if getattr(model, "distillation", False):
            answers = []
            for _path, image in items:
                if isinstance(image, torch.Tensor):
                    raise RuntimeError(ARTIST_STYLE_VECTOR_BACKEND_ERROR)
                vector = self._run_kaloscope_style_vector(image, priority)
                result = self._new_identification_result()
                self._result_from_probs(
                    result, self._run_kaloscope(image, priority), top_k, threshold
                )
                answers.append((vector, result))
            return answers

        batch = torch.stack(
            [
                image if isinstance(image, torch.Tensor) else self._transform(image)
                for _path, image in items
            ]
        )
        device = next(model.parameters()).device
        with torch.no_grad(), exclusive_ai_runtime(
            "artist-kaloscope-style-vector", priority=priority
        ):
            features = model(batch.to(device), return_features=True)
            if isinstance(features, tuple):
                features = features[0]
            normalized = head_bn(features)
            logits = head_l(normalized)
            probs = (
                torch.nn.functional.softmax(logits.float(), dim=1)
                .detach()
                .cpu()
                .numpy()
            )
            vectors = normalized.detach().float().cpu().numpy().astype(np.float32, copy=False)
        if vectors.ndim != 2 or vectors.shape[0] != len(items) or vectors.shape[1] == 0:
            raise RuntimeError(ARTIST_STYLE_VECTOR_BACKEND_ERROR)
        answers = []
        for index in range(len(items)):
            result = self._new_identification_result()
            self._result_from_probs(result, probs[index], top_k, threshold)
            answers.append((vectors[index], result))
        return answers

    def supports_style_vectors(self) -> bool:
        """True only for a loaded Kaloscope (LSNet) model with its head BN.

        The style-vector job checks this once before touching any image, so
        an ONNX / transformers model or an unprepared runtime fails the job
        up front instead of failing every image.
        """
        if not self._has_live_model() or self._backend != "kaloscope":
            return False
        if self._transform is None:
            return False
        return getattr(getattr(self._model, "head", None), "bn", None) is not None

    @property
    def style_vector_model_version(self) -> str:
        """Weights + layer identity stored beside every style vector."""
        return kaloscope_style_vector_model_version(self.model_path)

    def _run_torch_classifier(
        self, image: Image.Image, priority: int = PRIORITY_NORMAL
    ) -> np.ndarray:
        """Run inference with a Transformers-compatible image classifier."""
        import torch

        if self._processor is None:
            raise RuntimeError("Artist processor is not initialized.")

        inputs = self._processor(images=image, return_tensors="pt")

        assert self._model is not None
        with torch.no_grad(), exclusive_ai_runtime(
            "artist-transformers-inference", priority=priority
        ):
            outputs = self._model(**inputs)
            logits = outputs.logits[0]

        probs = torch.nn.functional.softmax(logits, dim=0)
        return probs.detach().cpu().numpy()

    def set_threshold(self, threshold: float):
        """Set the confidence threshold."""
        self.threshold = threshold

    def get_artists_list(self) -> List[str]:
        """Get the list of known artists."""
        return self.artists.copy()

    @property
    def vocabulary_size(self) -> int:
        """How many artists this model can actually name.

        Zero when no real label source is loaded, so callers never quote an
        unloaded identifier as if it already had Kaloscope's answer set.
        """
        return len(self.artists) if self._has_class_mapping else 0

    def knows_artist(self, name: str) -> bool:
        """Whether ``name`` is in the model's answer set.

        A False here is the single most useful thing the feature can tell a
        user: if the artist is not in the vocabulary, every prediction for
        their images is guaranteed to name somebody else.
        """
        if not self._has_class_mapping:
            return False
        normalized = str(name or "").strip().lower()
        if not normalized:
            return False
        if self._artist_lookup is None:
            self._artist_lookup = {str(a).strip().lower() for a in self.artists}
        return normalized in self._artist_lookup

    @staticmethod
    def is_available() -> bool:
        """Check if artist identification is available."""
        try:
            import torch  # noqa: F401
        except ImportError:
            return False

        if _is_kaloscope_model_id(ARTIST_HF_MODEL_ID):
            return _has_lsnet_runtime()

        try:
            from transformers import AutoImageProcessor, AutoModelForImageClassification  # noqa: F401
            return True
        except ImportError:
            return False


# Singleton
_identifier: Optional[ArtistIdentifier] = None
_identifier_lock = threading.Lock()


def _identifier_requires_rebuild(
    identifier: Optional[ArtistIdentifier],
    normalized_path: Optional[str],
    model_source: str,
    resolved_use_gpu: bool,
) -> bool:
    """Return whether a request needs a fresh identifier instance."""
    return (
        identifier is None
        or identifier.model_source != model_source
        or identifier.model_path != normalized_path
        or identifier.use_gpu != resolved_use_gpu
    )


def get_artist_identifier(
    model_path: Optional[str] = None,
    model_source: str = ARTIST_MODEL_SOURCE_DEFAULT,
    threshold: float = ARTIST_THRESHOLD_DEFAULT,
    use_gpu: Optional[bool] = None,
) -> ArtistIdentifier:
    """Get the singleton artist identifier.

    ``use_gpu`` None means "use the ARTIST_USE_GPU config default". A changed
    use_gpu rebuilds the singleton so a GPU-loaded model is not silently reused
    after the user switches to CPU (and vice versa).
    """
    global _identifier
    normalized_path = str(model_path).strip() if model_path else None
    resolved_use_gpu = ARTIST_USE_GPU if use_gpu is None else bool(use_gpu)

    current_identifier = _identifier
    if current_identifier is not None and not _identifier_requires_rebuild(
        current_identifier,
        normalized_path,
        model_source,
        resolved_use_gpu,
    ):
        return current_identifier

    with _identifier_lock:
        current_identifier = _identifier
        if current_identifier is not None and not _identifier_requires_rebuild(
            current_identifier,
            normalized_path,
            model_source,
            resolved_use_gpu,
        ):
            return current_identifier

        identifier = ArtistIdentifier(
            model_path=normalized_path,
            model_source=model_source,
            threshold=threshold,
            use_gpu=resolved_use_gpu,
        )
        _identifier = identifier
        return identifier
