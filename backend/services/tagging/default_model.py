"""The tagger the UI preselects on this computer: Haruka-Tagger.

It names the series, which the WD v3 tag list cannot, and far more characters
than that list, which stops around early 2024: 77 % and 85 % of the characters of
the prompts on 885 and on 500 pictures, SwinV2 42 % and 39 %
(2026-12-27, .plans/haruka-2026-12). PixAI v1.0 finds as many (75 % and 84 %), but
takes seven times as long. Haruka-Tagger needs the memory and the time of SwinV2 on
a card, DirectML included, and about twice its time on the CPU (1.4 s per picture
with four threads).

Who already has PixAI v1.0 and not Haruka-Tagger, on an NVIDIA card with room for
it, keeps PixAI: tags as good are not worth another download nobody asked for.

``SD_IMAGE_SORTER_DEFAULT_TAGGER_MODEL`` set explicitly always wins. A request
without a model name, and a computer nothing is known about, still use
``config.DEFAULT_TAGGER_MODEL`` (SwinV2).
"""

import logging
import os
from pathlib import Path
from typing import Any, Dict

import model_external
from config import DEFAULT_TAGGER_MODEL, TAGGER_MODELS, get_wd14_model_dir

logger = logging.getLogger(__name__)

DEFAULT_TAGGER_ENV = "SD_IMAGE_SORTER_DEFAULT_TAGGER_MODEL"
RECOMMENDED_TAGGER_MODEL = "haruka-tagger"
# The two files of PixAI v1.0 and the video memory in MiB of the cards they suit. An
# 8 GB card reports about 8,150-8,192, a 12 GB card 12,000-12,288; the full file
# needs about 8.3 GB free.
PIXAI_FILES = (("pixai-tagger-v1.0-light", 7_500.0), ("pixai-tagger-v1.0", 11_500.0))


def _explicit_default() -> str:
    return str(os.environ.get(DEFAULT_TAGGER_ENV) or "").strip()


def _cuda_card_vram_mb(system_info: Dict[str, Any]) -> float:
    """Memory of the NVIDIA card ONNX Runtime will use, in MiB (0 when none).

    With PyTorch the probe reports CUDA device 0, the card ONNX Runtime picks by
    default. Without it the NVIDIA entries of the adapter list are all there is;
    CUDA orders the fastest (usually largest) card first, so take the largest.
    """
    if system_info.get("torch_cuda_available"):
        return float(system_info.get("gpu_vram_total_mb") or 0)
    sizes = [
        float(device.get("vram_total_mb") or 0)
        for device in system_info.get("gpu_devices") or []
        if str(device.get("vendor") or "").lower() == "nvidia"
    ]
    if "nvidia" in str(system_info.get("gpu_name") or "").lower():
        sizes.append(float(system_info.get("gpu_vram_total_mb") or 0))
    return max(sizes, default=0.0)


def _is_on_disk(model_name: str) -> bool:
    """Whether the program has this tagger, in its own folder or a trusted one."""
    own = Path(get_wd14_model_dir()) / model_name / TAGGER_MODELS[model_name]["model_file"]
    return own.is_file() or model_external.wd14_files(model_name) is not None


def pick_default_tagger_model(system_info: Dict[str, Any]) -> str:
    """Haruka-Tagger, or the PixAI v1.0 that is already here and fits the card."""
    explicit = _explicit_default()
    if explicit:
        return explicit
    providers = system_info.get("onnx_providers") or []
    if not providers:
        return DEFAULT_TAGGER_MODEL
    if "CUDAExecutionProvider" in providers and not _is_on_disk(RECOMMENDED_TAGGER_MODEL):
        vram_mb = _cuda_card_vram_mb(system_info)
        for name, needed_mb in PIXAI_FILES:
            if vram_mb >= needed_mb and _is_on_disk(name):
                return name
    return RECOMMENDED_TAGGER_MODEL


def default_tagger_model() -> str:
    """This computer's default, from the hardware probe (cached there for ~30 s).

    Not cached here: a probe that ran before the GPU runtime was installed, or
    that failed, must not decide the default until the next restart.
    """
    explicit = _explicit_default()
    if explicit:
        return explicit
    from hardware_monitor import get_system_info

    try:
        system_info = get_system_info()
    except Exception as exc:
        logger.warning(
            "Hardware probe failed; default tagger stays %s: %s",
            DEFAULT_TAGGER_MODEL,
            exc,
        )
        return DEFAULT_TAGGER_MODEL
    return pick_default_tagger_model(system_info)


def model_center_tagger() -> str:
    """The tagger the "WD14" card of the Model Center prepares: this computer's default.

    A default set by hand can be a tagger with a card of its own (OppaiOracle, CL
    Tagger v2) or none of the program's; the card then prepares the small one.
    """
    name = default_tagger_model()
    entry = TAGGER_MODELS.get(name)
    if entry is None or entry.get("runtime_backend") or entry.get("captioner_only"):
        return DEFAULT_TAGGER_MODEL
    return name


def download_bytes(model_name: str) -> int:
    """How much the files of a tagger of the "WD14" card weigh."""
    entry = TAGGER_MODELS[model_name]
    others = (entry.get("external_data_pins") or {}).values()
    return int(entry["size_bytes"]) + sum(int(pin["size_bytes"]) for pin in others)
