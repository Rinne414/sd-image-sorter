"""
Runtime environment preparation shared by the API process and spawned workers.
"""

import logging
import os
import site
import sys
import threading

logger = logging.getLogger(__name__)

_prepare_lock = threading.Lock()
_prepared = False
_card_libraries_loaded = False

# Libraries that report usage unless told not to, and their off switches. The
# README promises that the program has no telemetry, so each one is off before
# it loads (importing this module is enough); a value the user set stays.
USAGE_REPORT_SWITCHES = {
    "YOLO_OFFLINE": "true",  # ultralytics: Google Analytics, with an id made from the network card
    "HF_HUB_DISABLE_TELEMETRY": "1",  # huggingface_hub and transformers
    "ORT_DISABLE_TELEMETRY": "1",  # ONNX Runtime's official Windows builds (newer than the pinned one)
}
for _switch, _off in USAGE_REPORT_SWITCHES.items():
    os.environ.setdefault(_switch, _off)


def _configure_onnxruntime() -> None:
    """Native diagnostics: actionable errors only. Usage events: off."""
    try:
        import onnxruntime as ort
    except (ImportError, OSError) as exc:
        logger.debug("ONNX Runtime logging configuration skipped: %s", exc)
        return

    switch_events_off = getattr(ort, "disable_telemetry_events", None)
    if callable(switch_events_off):
        switch_events_off()

    configure = getattr(ort, "set_default_logger_severity", None)
    if not callable(configure):
        logger.debug("ONNX Runtime does not expose set_default_logger_severity")
        return
    configure(3)


def load_card_libraries() -> None:
    """Call this before ONNX Runtime opens a model on the graphics card.

    It then shares the CUDA and cuDNN files of PyTorch. With its own loaded
    first, every PyTorch model (SAM 3, ToriiGate, the artist finder) fails with
    "WinError 127 ... cudnn_cnn64_9.dll" until the program is started again.
    Loading them takes a second, so a run on the processor does not ask for it.
    """
    global _card_libraries_loaded
    with _prepare_lock:
        if _card_libraries_loaded:
            return
        _card_libraries_loaded = True
        import onnxruntime as ort

        preload = getattr(ort, "preload_dlls", None)
        if not callable(preload) or "CUDAExecutionProvider" not in ort.get_available_providers():
            return
        try:
            preload()
        except Exception as exc:
            logger.warning("The graphics card files of ONNX Runtime could not be loaded: %s", exc)


def prepare_onnxruntime_environment() -> None:
    """Make NVIDIA CUDA/cuDNN wheel DLLs visible on Windows in every process."""
    global _prepared
    if _prepared:
        return

    if sys.platform != "win32":
        _configure_onnxruntime()
        _prepared = True
        return

    with _prepare_lock:
        if _prepared:
            return

        candidate_roots = set()
        try:
            for entry in site.getsitepackages():
                candidate_roots.add(os.path.join(entry, "nvidia"))
        except Exception as exc:
            logger.debug("Failed to inspect global site-packages for NVIDIA DLLs: %s", exc)

        try:
            user_site = site.getusersitepackages()
            if user_site:
                candidate_roots.add(os.path.join(user_site, "nvidia"))
        except Exception as exc:
            logger.debug("Failed to inspect user site-packages for NVIDIA DLLs: %s", exc)

        path_entries = set(filter(None, os.environ.get("PATH", "").split(os.pathsep)))
        for nvidia_root in candidate_roots:
            if not os.path.isdir(nvidia_root):
                continue
            try:
                package_names = os.listdir(nvidia_root)
            except OSError as exc:
                logger.debug("Failed to list %s: %s", nvidia_root, exc)
                continue

            for package_name in package_names:
                bin_dir = os.path.join(nvidia_root, package_name, "bin")
                if not os.path.isdir(bin_dir):
                    continue
                if bin_dir not in path_entries:
                    os.environ["PATH"] = bin_dir + os.pathsep + os.environ.get("PATH", "")
                    path_entries.add(bin_dir)
                try:
                    os.add_dll_directory(bin_dir)
                except (AttributeError, OSError):
                    pass

        _configure_onnxruntime()
        _prepared = True
