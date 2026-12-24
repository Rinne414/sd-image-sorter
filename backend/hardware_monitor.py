"""Hardware detection and memory monitoring for adaptive AI model inference."""
import json
import logging
import platform
import sys
import shutil
import subprocess
import threading
import time
from importlib import metadata
from typing import Any, Dict, List, Optional

from config import TAGGER_MODELS

logger = logging.getLogger(__name__)

# Cache hardware probe results for a short window so repeated calls (e.g.
# 12 ``recommend_tagger_config`` lookups inside ``get_system_info_payload``)
# don't each re-spawn ``nvidia-smi``, ``Get-CimInstance``, and torch.cuda.
# Hardware capabilities don't change every second; freshness within ~30s
# is fine for the tagger setup UI. ``invalidate_system_info_cache`` lets
# tests force a re-probe.
_SYSTEM_INFO_CACHE_TTL_SECONDS = 30.0
_SYSTEM_INFO_CACHE_LOCK = threading.Lock()
_SYSTEM_INFO_CACHE: Dict[str, Any] = {"value": None, "timestamp": 0.0}

# The installed video controllers do not change while the app runs, and the CIM
# query spawns a hidden PowerShell (about half a second, and antivirus tools flag
# repeated hidden PowerShell launches). Keep its raw output for the process;
# free VRAM still comes from nvidia-smi on every probe.
_CIM_VIDEO_CONTROLLERS: Dict[str, Optional[str]] = {"raw": None}


def invalidate_system_info_cache() -> None:
    with _SYSTEM_INFO_CACHE_LOCK:
        _SYSTEM_INFO_CACHE["value"] = None
        _SYSTEM_INFO_CACHE["timestamp"] = 0.0
        _CIM_VIDEO_CONTROLLERS["raw"] = None


def _cim_video_controllers_json(command: List[str]) -> str:
    with _SYSTEM_INFO_CACHE_LOCK:
        cached = _CIM_VIDEO_CONTROLLERS["raw"]
    if cached is not None:
        return cached
    raw = subprocess.check_output(command, text=True, timeout=10).strip()
    with _SYSTEM_INFO_CACHE_LOCK:
        _CIM_VIDEO_CONTROLLERS["raw"] = raw
    return raw


def _nvidia_smi_probe() -> List[Dict[str, Any]]:
    """Query nvidia-smi for per-GPU name + true VRAM. Returns [] if unavailable."""
    # Prefer the absolute path via PATH lookup (so we don't execute an
    # attacker-planted "nvidia-smi" from the CWD, which Windows resolves before
    # PATH), but fall back to the bare name so GPU detection still works in
    # unusual PATH/packaging setups.
    nvidia_smi = shutil.which("nvidia-smi") or "nvidia-smi"
    try:
        raw = subprocess.check_output(
            [
                nvidia_smi,
                "--query-gpu=name,memory.total,memory.free",
                "--format=csv,noheader,nounits",
            ],
            text=True,
            timeout=6,
            stderr=subprocess.DEVNULL,
        ).strip()
    except Exception as exc:
        logger.debug("nvidia-smi probe failed: %s", exc)
        return []

    results: List[Dict[str, Any]] = []
    for line in raw.splitlines():
        parts = [p.strip() for p in line.split(",")]
        if len(parts) < 2:
            continue
        name = parts[0]
        try:
            total_mb = float(parts[1])
        except ValueError:
            continue
        free_mb: Optional[float] = None
        if len(parts) >= 3:
            try:
                free_mb = float(parts[2])
            except ValueError:
                free_mb = None
        results.append({
            "name": name,
            "vendor": "nvidia",
            "vram_total_mb": total_mb,
            "vram_available_mb": free_mb,
        })
    return results


# Win32_VideoController.AdapterRAM is a 32-bit DWORD, capped at ~4 GB. Any value at
# this cap is unreliable for modern GPUs and should be replaced with nvidia-smi data.
WMI_ADAPTER_RAM_CAP_MB = 4095


def _detect_windows_gpu_devices() -> List[Dict[str, Any]]:
    """Best-effort Windows GPU enumeration via CIM to catch NVIDIA/Intel/AMD devices.

    NVIDIA VRAM reported by WMI is clamped at 4 GB due to the 32-bit AdapterRAM field,
    so we overlay nvidia-smi results when they are available.
    """
    if platform.system() != "Windows":
        return []

    try:
        command = [
            "powershell",
            "-NoProfile",
            "-Command",
            (
                "Get-CimInstance Win32_VideoController | "
                "Select-Object Name,AdapterRAM,PNPDeviceID | ConvertTo-Json -Compress"
            ),
        ]
        raw = _cim_video_controllers_json(command)
        if not raw:
            return []
        # Guard against a pathologically large JSON blob (e.g. a wedged or
        # spoofed PowerShell output) before handing it to the parser. A real
        # video-controller list is a few KB; 256 KB is already absurdly large.
        if len(raw) > 256_000:
            logger.debug("Windows GPU enumeration output too large (%d bytes); skipping", len(raw))
            return []

        parsed = json.loads(raw)
        rows = parsed if isinstance(parsed, list) else [parsed]
        devices: List[Dict[str, Any]] = []
        for row in rows:
            name = str(row.get("Name") or "").strip()
            if not name:
                continue

            lowered = name.lower()
            if "virtual" in lowered and "nvidia" not in lowered:
                continue
            if "microsoft basic render" in lowered:
                continue

            adapter_ram = row.get("AdapterRAM")
            vram_mb = None
            try:
                if adapter_ram:
                    vram_mb = round(float(adapter_ram) / (1024 ** 2), 0)
            except Exception:
                vram_mb = None

            vendor = "unknown"
            if "nvidia" in lowered:
                vendor = "nvidia"
            elif "intel" in lowered:
                vendor = "intel"
            elif "amd" in lowered or "radeon" in lowered:
                vendor = "amd"

            devices.append({
                "name": name,
                "vendor": vendor,
                "vram_total_mb": vram_mb,
                "pnp_device_id": row.get("PNPDeviceID"),
            })

        nvidia_true = _nvidia_smi_probe()
        if nvidia_true:
            # WMI enumerates in PnP order; nvidia-smi enumerates in NVML/CUDA
            # order. On dual-NVIDIA rigs the two orders can diverge, so match
            # by name first and only fall back to positional matching when the
            # names don't uniquely line up (e.g. two identical cards).
            consumed = [False] * len(nvidia_true)
            for device in devices:
                if device.get("vendor") != "nvidia":
                    continue
                wmi_name = (device.get("name") or "").strip().lower()
                truth_idx: Optional[int] = None
                for idx, truth in enumerate(nvidia_true):
                    if consumed[idx]:
                        continue
                    if (truth.get("name") or "").strip().lower() == wmi_name:
                        truth_idx = idx
                        break
                if truth_idx is None:
                    for idx in range(len(nvidia_true)):
                        if not consumed[idx]:
                            truth_idx = idx
                            break
                if truth_idx is None:
                    break
                consumed[truth_idx] = True
                truth = nvidia_true[truth_idx]
                wmi_vram = device.get("vram_total_mb")
                if wmi_vram is None or wmi_vram <= WMI_ADAPTER_RAM_CAP_MB + 1:
                    device["vram_total_mb"] = truth.get("vram_total_mb")
                if truth.get("vram_available_mb") is not None:
                    device["vram_available_mb"] = truth["vram_available_mb"]

        return devices
    except Exception as exc:
        logger.debug("Windows GPU enumeration failed: %s", exc)
        return []


def get_system_info(*, refresh: bool = False) -> Dict[str, Any]:
    """Return cached hardware probe data (TTL ~30s) unless ``refresh`` is true."""
    if not refresh:
        with _SYSTEM_INFO_CACHE_LOCK:
            cached = _SYSTEM_INFO_CACHE["value"]
            ts = _SYSTEM_INFO_CACHE["timestamp"]
            if cached is not None and (time.time() - ts) < _SYSTEM_INFO_CACHE_TTL_SECONDS:
                # Return a copy so callers can't mutate the cached dict.
                return dict(cached)

    info = _collect_system_info()
    with _SYSTEM_INFO_CACHE_LOCK:
        _SYSTEM_INFO_CACHE["value"] = dict(info)
        _SYSTEM_INFO_CACHE["timestamp"] = time.time()
    return info


def _apply_torch_subprocess_probe(info: Dict[str, Any]) -> None:
    """CUDA availability, and the device name and size, from the cached torch subprocess probe."""
    try:
        import model_health_probes

        probe = model_health_probes._probe_torch_runtime()
    except Exception as exc:
        logger.debug("torch subprocess probe failed: %s", exc)
        return
    if not probe.get("torch_cuda_available"):
        return
    info["torch_cuda_available"] = True
    info["gpu_name"] = probe.get("gpu_name") or info["gpu_name"]
    if probe.get("gpu_vram_total_mb"):
        info["gpu_vram_total_mb"] = probe["gpu_vram_total_mb"]


def _collect_system_info() -> Dict[str, Any]:
    """
    Detect system hardware capabilities for AI model inference.

    Returns a dictionary with:
    - total_ram_gb, available_ram_gb (via psutil)
    - gpu_name, gpu_vram_total_mb, gpu_vram_available_mb (via torch.cuda or pynvml, fallback to None)
    - cpu_count, os_platform
    - onnx_providers (from onnxruntime.get_available_providers())

    All GPU detection is wrapped in try/except and falls back gracefully.
    """
    info: Dict[str, Any] = {
        "total_ram_gb": None,
        "available_ram_gb": None,
        "gpu_name": None,
        "gpu_vram_total_mb": None,
        "gpu_vram_available_mb": None,
        "torch_cuda_available": False,
        "cpu_count": None,
        "os_platform": platform.system(),
        "onnx_providers": [],
        "gpu_devices": [],
        "onnxruntime_version": None,
        "onnxruntime_gpu_version": None,
        "onnxruntime_conflict": False,
    }

    # --- RAM via psutil ---
    try:
        import psutil

        mem = psutil.virtual_memory()
        info["total_ram_gb"] = round(mem.total / (1024 ** 3), 2)
        info["available_ram_gb"] = round(mem.available / (1024 ** 3), 2)
    except Exception as exc:
        logger.debug("psutil RAM detection failed: %s", exc)

    # --- CPU count ---
    try:
        import multiprocessing

        info["cpu_count"] = multiprocessing.cpu_count()
    except Exception as exc:
        logger.debug("CPU count detection failed: %s", exc)

    # --- Windows multi-GPU enumeration (NVIDIA / Intel / AMD) ---
    info["gpu_devices"] = _detect_windows_gpu_devices()

    # --- GPU via torch.cuda, only when torch is already loaded ---
    # Importing torch here cost 865 MB of memory and a CUDA context holding
    # VRAM next to the user's ComfyUI, on every start (the boot warm-up runs
    # this probe; measured 2026-11-08). Otherwise the cached subprocess probe
    # answers, and its CUDA context ends with the subprocess.
    torch = sys.modules.get("torch")
    if torch is None:
        _apply_torch_subprocess_probe(info)
    try:
        if torch is not None and torch.cuda.is_available():
            info["torch_cuda_available"] = True
            info["gpu_name"] = torch.cuda.get_device_name(0)
            try:
                props = torch.cuda.get_device_properties(0)
                info["gpu_vram_total_mb"] = round(props.total_mem / (1024 ** 2), 0)
            except Exception:
                pass
            try:
                free_mem, total_mem = torch.cuda.mem_get_info(0)
                info["gpu_vram_available_mb"] = round(free_mem / (1024 ** 2), 0)
                if info["gpu_vram_total_mb"] is None:
                    info["gpu_vram_total_mb"] = round(total_mem / (1024 ** 2), 0)
            except Exception:
                pass
    except Exception as exc:
        logger.debug("torch.cuda GPU detection failed: %s", exc)

    # --- Fallback GPU via pynvml if torch didn't work ---
    if info["gpu_name"] is None:
        try:
            import pynvml  # type: ignore

            pynvml.nvmlInit()
            handle = pynvml.nvmlDeviceGetHandleByIndex(0)
            info["gpu_name"] = pynvml.nvmlDeviceGetName(handle)
            if isinstance(info["gpu_name"], bytes):
                info["gpu_name"] = info["gpu_name"].decode("utf-8")
            mem_info = pynvml.nvmlDeviceGetMemoryInfo(handle)
            info["gpu_vram_total_mb"] = round(mem_info.total / (1024 ** 2), 0)
            info["gpu_vram_available_mb"] = round(mem_info.free / (1024 ** 2), 0)
            pynvml.nvmlShutdown()
        except Exception as exc:
            logger.debug("pynvml GPU detection failed: %s", exc)

    # --- Final fallback from enumerated devices (nvidia-smi has already overlaid
    #     accurate NVIDIA VRAM on top of the 4 GB-capped WMI AdapterRAM) ---
    if info["gpu_name"] is None and info["gpu_devices"]:
        primary = info["gpu_devices"][0]
        info["gpu_name"] = primary.get("name")
        info["gpu_vram_total_mb"] = primary.get("vram_total_mb")
        if info["gpu_vram_available_mb"] is None:
            info["gpu_vram_available_mb"] = primary.get("vram_available_mb")
    elif info["gpu_devices"]:
        # torch / pynvml already populated gpu_name. If they missed VRAM numbers,
        # borrow from the matching enumerated device.
        for device in info["gpu_devices"]:
            if device.get("name") == info["gpu_name"]:
                if info["gpu_vram_total_mb"] is None:
                    info["gpu_vram_total_mb"] = device.get("vram_total_mb")
                if info["gpu_vram_available_mb"] is None:
                    info["gpu_vram_available_mb"] = device.get("vram_available_mb")
                break

    # --- ONNX Runtime providers ---
    try:
        from runtime_env import prepare_onnxruntime_environment

        prepare_onnxruntime_environment()
        import onnxruntime as ort  # type: ignore

        info["onnx_providers"] = ort.get_available_providers()
    except Exception as exc:
        logger.debug("ONNX Runtime provider detection failed: %s", exc)

    # --- Installed ONNX Runtime distributions ---
    try:
        info["onnxruntime_version"] = metadata.version("onnxruntime")
    except metadata.PackageNotFoundError:
        info["onnxruntime_version"] = None
    except Exception as exc:
        logger.debug("onnxruntime package inspection failed: %s", exc)

    try:
        info["onnxruntime_gpu_version"] = metadata.version("onnxruntime-gpu")
    except metadata.PackageNotFoundError:
        info["onnxruntime_gpu_version"] = None
    except Exception as exc:
        logger.debug("onnxruntime-gpu package inspection failed: %s", exc)

    info["onnxruntime_conflict"] = bool(info["onnxruntime_version"] and info["onnxruntime_gpu_version"])

    return info


# The GPU batch caps below were tuned on 448 px taggers. Activation memory
# grows with the input area, so a model that reads larger images gets a
# proportionally smaller cap (PixAI v1.0 at 1008 px: about 1/5). Smaller inputs
# keep the 448 px cap rather than a larger one. Decision D46.
BATCH_CAP_REFERENCE_SIZE = 448

# Share of the free GPU memory / free RAM one batch may use when a model states
# its working memory per picture (``activation_mb_per_image``). The rest stays
# for the session's weights, other programs and fragmentation.
GPU_BATCH_MEMORY_SHARE = 0.5
CPU_BATCH_MEMORY_SHARE = 0.25


def memory_bound_batch(
    batch_size: int,
    per_image_mb: Any,
    free_mb: Optional[float],
    share: float,
    weights_mb: float = 0.0,
) -> int:
    """Clamp ``batch_size`` so weights plus the batch fit in ``share`` of ``free_mb``.

    Models whose working memory per picture is far above the 448 px WD models
    the caps were tuned on (DanbooruTagQuery: ~0.65-1.1 GB vs ~0.11 GB) state it
    in the registry; without the figure or the free memory the batch is
    unchanged. The result is never below 1.
    """
    try:
        per_image = float(per_image_mb or 0)
    except (TypeError, ValueError):
        per_image = 0.0
    if per_image <= 0 or not free_mb:
        return batch_size
    budget = float(free_mb) * share - max(0.0, float(weights_mb or 0))
    return max(1, min(batch_size, int(budget // per_image)))


def _batch_activation_mb(model_config: Dict[str, Any]) -> Any:
    """Working memory per picture that a batch multiplies (None: not batched).

    A graph fixed at one picture per call (PixAI v1.0) holds one picture's
    working memory whatever the chunk size; its figure still sizes the GPU
    check and the CUDA limit (gpu_headroom), not the chunk.
    """
    if model_config.get("graph_batch_size") == 1:
        return None
    return model_config.get("activation_mb_per_image")


def _model_weights_mb(model_config: Dict[str, Any]) -> float:
    from gpu_headroom import model_weights_mb

    return model_weights_mb(model_config)


def gpu_input_area_scale(model_config: Dict[str, Any]) -> float:
    """Factor (<= 1) applied to GPU batch caps for the model's input size."""
    try:
        size = int(model_config.get("image_size") or 0)
    except (TypeError, ValueError):
        size = 0
    if size <= BATCH_CAP_REFERENCE_SIZE:
        return 1.0
    return (BATCH_CAP_REFERENCE_SIZE / size) ** 2


def recommend_tagger_config(
    system_info: Dict[str, Any],
    model_name: Optional[str] = None,
    use_gpu: Optional[bool] = None,
) -> Dict[str, Any]:
    """
    Recommend tagger configuration based on detected hardware.

    Args:
        system_info: Output from get_system_info().

    Returns a dictionary with:
    - recommended_batch_size: int
    - recommended_use_gpu: bool
    - recommended_session_refresh_interval: int (0: no periodic rebuild; errors still rebuild)
    - risk_level: "low" / "medium" / "high"
    - message: human-readable recommendation string
    - message_parts: the same sentences as {code, params}; the page says them as `tagger.computer.<code>`
    """
    vram_mb = system_info.get("gpu_vram_total_mb")
    gpu_name = system_info.get("gpu_name")
    has_gpu = gpu_name is not None

    onnx_providers = system_info.get("onnx_providers") or []
    has_cuda_provider = "CUDAExecutionProvider" in onnx_providers
    has_dml_provider = "DmlExecutionProvider" in onnx_providers
    model_key = str(model_name or "").strip().lower()
    torch_cuda_available = bool(system_info.get("torch_cuda_available"))
    uses_torch_cuda_runtime = "toriigate" in model_key
    has_any_gpu_provider = has_cuda_provider or has_dml_provider or (uses_torch_cuda_runtime and torch_cuda_available)

    if use_gpu is None:
        use_gpu = has_gpu and has_any_gpu_provider
    else:
        use_gpu = bool(use_gpu and has_gpu and has_any_gpu_provider)

    ram_gb = system_info.get("total_ram_gb") or 8
    available_ram_gb = system_info.get("available_ram_gb") or ram_gb
    available_vram_mb = system_info.get("gpu_vram_available_mb") or vram_mb
    model_config = TAGGER_MODELS.get(model_key, {})
    is_custom_model = model_key == "custom"
    runtime_backend = str(model_config.get("runtime_backend", "wd14")).lower()
    safety_tier = str(model_config.get("runtime_safety_tier") or "").strip().lower()
    if not safety_tier:
        if runtime_backend == "toriigate":
            safety_tier = "vlm"
        elif "eva02" in model_key or model_key in {"camie-tagger-v2", "pixai-tagger-v0.9"}:
            safety_tier = "heavy"
        elif model_key == "wd-vit-tagger-v3":
            safety_tier = "light"
        else:
            safety_tier = "balanced"

    def apply_gpu_model_cap(batch_size_value: int) -> int:
        if is_custom_model:
            usable_vram_mb = available_vram_mb if available_vram_mb is not None else vram_mb
            if usable_vram_mb is None or usable_vram_mb < 6000:
                return min(batch_size_value, 2)
            if usable_vram_mb < 10000:
                return min(batch_size_value, 4)
            return min(batch_size_value, 8)
        if safety_tier == "vlm":
            return 1
        if safety_tier != "heavy":
            return batch_size_value

        capacity_vram_mb = vram_mb
        if capacity_vram_mb is None:
            capacity_vram_mb = available_vram_mb

        if available_vram_mb is not None:
            if available_vram_mb < 2500:
                return min(batch_size_value, 2)
            if available_vram_mb < 4000:
                return min(batch_size_value, 4)
            if available_vram_mb < 8000:
                return min(batch_size_value, 8)

        if capacity_vram_mb is None or capacity_vram_mb < 4000:
            return min(batch_size_value, 2)
        if capacity_vram_mb < 8000:
            return min(batch_size_value, 8)
        if capacity_vram_mb < 12000:
            return min(batch_size_value, 16)
        if capacity_vram_mb < 16000:
            return min(batch_size_value, 24)
        if capacity_vram_mb < 24000:
            return min(batch_size_value, 32)
        return min(batch_size_value, 48)

    def apply_cpu_model_cap(batch_size_value: int) -> int:
        if is_custom_model:
            if available_ram_gb < 10:
                return min(batch_size_value, 2)
            if available_ram_gb < 18:
                return min(batch_size_value, 4)
            return min(batch_size_value, 8)
        if safety_tier == "vlm":
            return 1
        if safety_tier != "heavy":
            return batch_size_value

        if available_ram_gb < 8:
            return min(batch_size_value, 2)
        if available_ram_gb < 12:
            return min(batch_size_value, 4)
        if available_ram_gb < 20:
            return min(batch_size_value, 8)
        if available_ram_gb < 32:
            return min(batch_size_value, 16)
        return min(batch_size_value, 24)

    if use_gpu and vram_mb is not None:
        if available_vram_mb is not None and available_vram_mb < 2500:
            batch_size = 2
        elif vram_mb < 4000:
            batch_size = 4
        elif vram_mb < 8000:
            batch_size = 12
        elif vram_mb < 12000:
            batch_size = 24
        elif vram_mb < 16000:
            batch_size = 32
        elif vram_mb < 24000:
            batch_size = 48
        else:
            batch_size = 64
        batch_size = max(
            1, int(apply_gpu_model_cap(batch_size) * gpu_input_area_scale(model_config))
        )
        batch_size = memory_bound_batch(
            batch_size,
            _batch_activation_mb(model_config),
            available_vram_mb if available_vram_mb is not None else vram_mb,
            GPU_BATCH_MEMORY_SHARE,
            weights_mb=_model_weights_mb(model_config),
        )
    else:
        # CPU / fallback runtimes: keep memory-pressure clamps, but do not waste
        # modern 32-64GB desktops with tiny queue chunks during huge library runs.
        if available_ram_gb < 8:
            batch_size = 4
        elif available_ram_gb < 12:
            batch_size = 6
        elif available_ram_gb < 20:
            batch_size = 12
        elif available_ram_gb < 32:
            batch_size = 24
        else:
            batch_size = 32

        total_ram_gb = system_info.get("total_ram_gb") or available_ram_gb
        if total_ram_gb >= 24 and available_ram_gb >= 4:
            batch_size = max(batch_size, 8)
        batch_size = max(1, apply_cpu_model_cap(batch_size))
        batch_size = memory_bound_batch(
            batch_size,
            _batch_activation_mb(model_config),
            float(available_ram_gb) * 1024 if available_ram_gb else None,
            CPU_BATCH_MEMORY_SHARE,
            weights_mb=_model_weights_mb(model_config),
        )

    session_refresh_interval = 0

    # Determine risk level
    if use_gpu:
        if (vram_mb is not None and vram_mb < 4000) or (available_vram_mb is not None and available_vram_mb < 2000):
            risk_level = "high"
        elif (vram_mb is not None and vram_mb < 8000) or (available_vram_mb is not None and available_vram_mb < 4000):
            risk_level = "medium"
        else:
            risk_level = "low"
    else:
        risk_level = "low"

    # Build message: every sentence with a name, so that the page can say it in its own language.
    parts: List[Dict[str, Any]] = []

    def say(code: str, text: str, **params: Any) -> None:
        parts.append({"code": code, "text": text, "params": params})

    if use_gpu:
        if has_cuda_provider:
            runtime_label = "CUDA"
        elif has_dml_provider:
            runtime_label = "DirectML"
        elif uses_torch_cuda_runtime and torch_cuda_available:
            runtime_label = "CUDA (Torch)"
        else:
            runtime_label = "GPU"
        vram_fragment = f" ({int(vram_mb)}MB VRAM)" if vram_mb is not None else ""
        say("gpu", f"{runtime_label} GPU detected: {gpu_name}{vram_fragment}.", gpu=gpu_name, memory=round(vram_mb / 1024) if vram_mb else None)
        if risk_level == "high":
            say("memoryTight", "VRAM headroom is tight right now. Auto runtime lowered the true batch size.")
        elif risk_level == "medium":
            say("memoryModerate", "Moderate VRAM headroom. Auto runtime is using a balanced true batch size.")
        else:
            say("memoryPlenty", "Sufficient VRAM for aggressive batched GPU inference.")
        if gpu_input_area_scale(model_config) < 1.0:
            say(
                "largeInput",
                f"This model reads {int(model_config['image_size'])} px images, "
                "so its GPU batch is scaled down to match.",
                size=int(model_config["image_size"]),
            )
    else:
        if system_info.get("onnxruntime_conflict"):
            say(
                "twoRuntimes",
                "Both onnxruntime and onnxruntime-gpu are installed. "
                "On Windows the launcher should keep only onnxruntime-gpu (NVIDIA) "
                "or onnxruntime-directml (Intel / AMD). "
                "Running on CPU until the package state is repaired.",
            )
        elif has_gpu and not (has_cuda_provider or has_dml_provider):
            say(
                "gpuUnused",
                f"GPU detected ({gpu_name}) but no GPU execution provider is available in ONNX Runtime. "
                "Install onnxruntime-gpu for NVIDIA or onnxruntime-directml for Intel / AMD. Running on CPU.",
                gpu=gpu_name,
            )
        else:
            say("noGpu", "No GPU detected. Running on CPU.")

    extra_devices = [
        device.get("name")
        for device in (system_info.get("gpu_devices") or [])
        if device.get("name") and device.get("name") != gpu_name
    ]
    if extra_devices:
        say("alsoFound", "Also detected: " + ", ".join(extra_devices[:3]) + ".", names=", ".join(extra_devices[:3]))
    if is_custom_model:
        say(
            "customModel",
            "Custom ONNX models stay on a conservative starting chunk until the model proves stable on this machine.",
        )
    message = " ".join(part["text"] for part in parts)

    return {
        "recommended_batch_size": batch_size,
        "recommended_cpu_chunk_size": min(32, max(1, batch_size)),
        "recommended_use_gpu": use_gpu,
        "recommended_session_refresh_interval": session_refresh_interval,
        "risk_level": risk_level,
        "message": message,
        "message_parts": [{"code": part["code"], "params": part["params"]} for part in parts],
        "runtime_safety_tier": safety_tier,
    }


def check_memory_pressure() -> Dict[str, Any]:
    """
    Check current memory pressure (RAM and VRAM).

    Returns a dictionary with:
    - ram_available_gb: float or None
    - ram_total_gb: float or None
    - ram_percent_used: float or None
    - vram_available_mb: float or None (None if no GPU)
    - vram_percent_used: float or None (None if no GPU)
    - should_pause: bool (True when mem.percent >= 95, relative to total RAM)
    - should_restart_session: bool (True when VRAM available < 500MB and GPU is in use)
    """
    result: Dict[str, Any] = {
        "ram_available_gb": None,
        "ram_total_gb": None,
        "ram_percent_used": None,
        "vram_available_mb": None,
        "vram_percent_used": None,
        "should_pause": False,
        "should_restart_session": False,
    }

    # --- RAM pressure ---
    try:
        import psutil

        mem = psutil.virtual_memory()
        result["ram_available_gb"] = round(mem.available / (1024 ** 3), 2)
        result["ram_total_gb"] = round(mem.total / (1024 ** 3), 2)
        result["ram_percent_used"] = mem.percent
        # Pressure is relative to total, not absolute. A 32 GB box with 1.5 GB
        # free is fine; a 4 GB box with 1.5 GB free is fine too. Both at 95%+
        # used are actually tight.
        if mem.percent >= 95.0:
            result["should_pause"] = True
    except Exception as exc:
        logger.debug("psutil memory check failed: %s", exc)

    # --- VRAM pressure via torch.cuda ---
    vram_checked = False
    try:
        import torch

        if torch.cuda.is_available():
            free_mem, total_mem = torch.cuda.mem_get_info(0)
            result["vram_available_mb"] = round(free_mem / (1024 ** 2), 0)
            if total_mem > 0:
                used_pct = ((total_mem - free_mem) / total_mem) * 100
                result["vram_percent_used"] = round(used_pct, 1)
            if result["vram_available_mb"] < 500:
                result["should_restart_session"] = True
            vram_checked = True
    except Exception as exc:
        logger.debug("torch.cuda VRAM check failed: %s", exc)

    # --- Fallback VRAM via pynvml ---
    if not vram_checked:
        try:
            import pynvml  # type: ignore

            pynvml.nvmlInit()
            handle = pynvml.nvmlDeviceGetHandleByIndex(0)
            mem_info = pynvml.nvmlDeviceGetMemoryInfo(handle)
            result["vram_available_mb"] = round(mem_info.free / (1024 ** 2), 0)
            if mem_info.total > 0:
                used_pct = (mem_info.used / mem_info.total) * 100
                result["vram_percent_used"] = round(used_pct, 1)
            if result["vram_available_mb"] < 500:
                result["should_restart_session"] = True
            pynvml.nvmlShutdown()
        except Exception as exc:
            logger.debug("pynvml VRAM check failed: %s", exc)

    return result
