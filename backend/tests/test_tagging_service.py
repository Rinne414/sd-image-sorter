"""
Unit tests for tagging service runtime planning.
"""

import multiprocessing
import queue
import sys
import threading
from pathlib import Path
from typing import Callable
from unittest.mock import patch

import pytest
from fastapi import BackgroundTasks, HTTPException
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent.parent))

import database as db  # noqa: E402
import services.tagging_service as tagging_service  # noqa: E402
from services.tagging_service import TagImportRequest, TagRequest, TaggingService  # noqa: E402
from services.tagging_service import _build_tag_progress_state  # noqa: E402
from services.tagging_service import _format_runtime_adjustment_message  # noqa: E402
from services.tagging_service import _iter_rescaling_batches  # noqa: E402
from hardware_monitor import recommend_tagger_config  # noqa: E402


def test_runtime_plan_applies_requested_chunk_size_for_regular_gpu_models():
    service = TaggingService()
    request = TagRequest(
        model_name="wd-swinv2-tagger-v3",
        use_gpu=True,
        batch_size=64,
    )

    with patch("hardware_monitor.get_system_info", return_value={}), patch(
        "hardware_monitor.recommend_tagger_config",
        return_value={
            "recommended_batch_size": 64,
            "recommended_cpu_chunk_size": 32,
            "recommended_session_refresh_interval": 180,
        },
    ):
        runtime_plan = service._build_runtime_plan(request)

    assert runtime_plan["effective_use_gpu"] is True
    assert runtime_plan["gpu_locked"] is False
    assert runtime_plan["fetch_batch_size"] == 64
    # One commit per chunk; gc only every few hundred images.
    assert runtime_plan["commit_interval"] == 64
    assert runtime_plan["gc_interval"] == 256


def test_runtime_plan_clamps_requested_chunk_size_for_supported_gpu_range():
    service = TaggingService()
    request = TagRequest(
        model_name="wd-eva02-large-tagger-v3",
        use_gpu=True,
        batch_size=64,
    )

    with patch("hardware_monitor.get_system_info", return_value={}), patch(
        "hardware_monitor.recommend_tagger_config",
        return_value={
            "recommended_batch_size": 48,
            "recommended_cpu_chunk_size": 24,
            "recommended_session_refresh_interval": 180,
        },
    ):
        runtime_plan = service._build_runtime_plan(request)

    assert runtime_plan["effective_use_gpu"] is True
    assert runtime_plan["gpu_locked"] is False
    assert runtime_plan["fetch_batch_size"] == 48
    assert runtime_plan["commit_interval"] == 48
    assert runtime_plan["gc_interval"] == 256


def test_runtime_adjustment_message_reports_gpu_backoff_and_cpu_fallback():
    message = _format_runtime_adjustment_message(
        {
            "backoff_steps": [
                {"mode": "gpu_backoff", "from": 32, "to": 16},
                {"mode": "cpu_fallback", "from": 1, "to": 1},
            ],
            "used_cpu_fallback": True,
            "final_chunk_size": 1,
        }
    )

    assert "GPU batch 32->16" in message
    assert "GPU batch 1->CPU fallback" in message
    assert "continued on CPU" in message


def test_runtime_plan_uses_small_gpu_chunks_for_toriigate():
    service = TaggingService()
    request = TagRequest(
        model_name="toriigate-0.5",
        use_gpu=True,
        batch_size=16,
    )

    runtime_plan = service._build_runtime_plan(request)

    assert runtime_plan["effective_use_gpu"] is True
    assert runtime_plan["fetch_batch_size"] == 1
    assert "multimodal caption backend" in runtime_plan["startup_notice"]


def test_toriigate_validation_blocks_gpu_when_system_ram_is_below_minimum():
    """Verify the GPU hardware floor still rejects clearly-undersized hosts.

    v3.2.2: thresholds were retuned to the actual ToriiGate-0.5 BF16 footprint
    (16 GB total RAM / 4 GB free / 12 GB VRAM / 10.5 GB free VRAM). The
    previous 48 GB / 12 GB / 16 GB / 12 GB numbers blocked any 32 GB
    workstation - including the user's 32 GB / RTX 3090 setup that can
    actually run the model fine - so this test now uses an 8 GB RAM box to
    exercise the same code path with a value that's still below the floor.

    v3.5.0: ToriiGate is captioner-only, so the request path 400s before this
    gate runs. The gate stays as the safety net behind the captioner_only flag
    (v3.4.3 black-screen incident) and is tested directly here.
    """
    service = TaggingService()

    with patch(
        "hardware_monitor.get_system_info",
        return_value={
            "total_ram_gb": 8,
            "available_ram_gb": 2,
            "gpu_vram_total_mb": 24576,
            "gpu_vram_available_mb": 20000,
            "torch_cuda_available": True,
            "onnx_providers": ["CPUExecutionProvider"],
        },
    ):
        try:
            service._validate_model_hardware_requirements("toriigate-0.5", use_gpu=True)
        except HTTPException as exc:
            assert exc.status_code == 409
            assert "ToriiGate GPU mode is blocked" in exc.detail
            assert "16 GB RAM" in exc.detail
        else:
            raise AssertionError("Expected ToriiGate hardware validation to reject 8 GB RAM")


def test_toriigate_validation_allows_32gb_ram_24gb_vram_box():
    """Hardware-floor scenario: 32 GB RAM + RTX 3090 (24 GB VRAM, ~14 GB free
    after closing other apps) passes the safety-net gate. Direct-call test —
    the request path 400s earlier because ToriiGate is captioner-only."""
    service = TaggingService()

    with patch(
        "hardware_monitor.get_system_info",
        return_value={
            "total_ram_gb": 32,
            "available_ram_gb": 8,
            "gpu_vram_total_mb": 24576,
            "gpu_vram_available_mb": 14000,
            "torch_cuda_available": True,
            "onnx_providers": ["CPUExecutionProvider"],
        },
    ):
        # Should not raise
        service._validate_model_hardware_requirements("toriigate-0.5", use_gpu=True)


def test_toriigate_validation_allows_gpu_when_minimums_are_met():
    service = TaggingService()

    with patch(
        "hardware_monitor.get_system_info",
        return_value={
            "total_ram_gb": 64,
            "available_ram_gb": 28,
            "gpu_vram_total_mb": 24576,
            "gpu_vram_available_mb": 20000,
            "torch_cuda_available": True,
            "onnx_providers": ["CPUExecutionProvider"],
        },
    ):
        service._validate_model_hardware_requirements("toriigate-0.5", use_gpu=True)


def test_progress_state_preserves_actual_runtime_and_memory_pressure_fields():
    state = _build_tag_progress_state(
        "running",
        current=3,
        total=10,
        tagged=2,
        errors=1,
        message="GPU fell back to CPU",
        runtime_backend_target="gpu",
        runtime_backend_actual="cpu",
        runtime_backend_reason="CUDA unavailable",
        memory_pressure_warning="Low RAM detected",
    )

    assert state["runtime_backend_target"] == "gpu"
    assert state["runtime_backend_actual"] == "cpu"
    assert state["runtime_backend_reason"] == "CUDA unavailable"
    assert state["memory_pressure_warning"] == "Low RAM detected"


def test_progress_state_defaults_actual_backend_to_empty_when_unknown():
    """Before the tagger session exists, the worker should not claim an actual
    backend. Empty string tells the UI to fall back to the target chip and
    avoids the "GPU target -> GPU actual -> CPU actual" flip when ONNX silently
    downgrades to CPU."""
    state = _build_tag_progress_state(
        "running",
        runtime_backend_target="gpu",
        message="Loading model on GPU...",
    )

    assert state["runtime_backend_target"] == "gpu"
    assert state["runtime_backend_actual"] == ""
    assert state["runtime_backend_reason"] == ""


def test_rescaling_batches_visit_every_id_when_batch_size_shrinks_mid_run():
    """Regression for the memory-pressure path: when batch_size was reduced
    during the outer loop, the old range(0, total, batch_size) iterator kept
    stepping by the ORIGINAL size and silently skipped images. The worker now
    re-reads batch_size each iteration and advances by the slice length, so
    every id is visited exactly once no matter how often the chunk shrinks."""
    all_ids = list(range(20))
    state = {"size": 8}
    visited: list[int] = []

    for idx, (_, batch_ids) in enumerate(_iter_rescaling_batches(all_ids, lambda: state["size"])):
        visited.extend(batch_ids)
        if idx == 0:
            state["size"] = 4  # simulate memory-pressure halving after the first chunk

    assert visited == list(range(20))


def test_rescaling_batches_still_progress_when_batch_size_goes_to_zero():
    """If a caller bug ever drove batch_size to 0, the helper must still make
    forward progress instead of spinning forever. It clamps to at least 1."""
    all_ids = list(range(5))
    visited: list[int] = []

    for _, batch_ids in _iter_rescaling_batches(all_ids, lambda: 0):
        visited.extend(batch_ids)

    assert visited == list(range(5))


def test_hardware_recommendation_prefers_gpu_for_toriigate_with_torch_cuda_only():
    recommendation = recommend_tagger_config(
        {
            "gpu_name": "NVIDIA GeForce RTX 4090",
            "gpu_vram_total_mb": 24576,
            "gpu_vram_available_mb": 20000,
            "torch_cuda_available": True,
            "onnx_providers": ["CPUExecutionProvider"],
        },
        model_name="toriigate-0.5",
    )

    assert recommendation["recommended_use_gpu"] is True
    assert recommendation["risk_level"] == "low"


def _build_custom_runtime_plan(request: TagRequest):
    service = TaggingService()
    with patch(
        "hardware_monitor.get_system_info",
        return_value={
            "gpu_name": "NVIDIA GeForce RTX 4090",
            "gpu_vram_total_mb": 24576,
            "gpu_vram_available_mb": 22000,
            "torch_cuda_available": True,
            "onnx_providers": ["CUDAExecutionProvider", "CPUExecutionProvider"],
            "total_ram_gb": 64,
            "available_ram_gb": 40,
        },
    ):
        return service._build_runtime_plan(request)


def _write_custom_tagger_files(tmp_path: Path, *, profile: str = "wd14") -> tuple[Path, Path]:
    model_path = tmp_path / f"{profile}-custom.onnx"
    model_path.write_bytes(b"fake custom onnx")
    if profile == "camie-tagger-v2":
        tags_path = tmp_path / "camie-tagger-v2-metadata.json"
        tags_path.write_text("{}", encoding="utf-8")
    else:
        tags_path = tmp_path / "selected_tags.csv"
        tags_path.write_text("id,name,category\n0,1girl,0\n", encoding="utf-8")
    return model_path, tags_path


def test_runtime_plan_maps_legacy_custom_model_paths_to_wd14_profile(tmp_path: Path):
    model_path, tags_path = _write_custom_tagger_files(tmp_path)

    plan = _build_custom_runtime_plan(
        TagRequest(
            model_name="custom",
            model_path=str(model_path),
            tags_path=str(tags_path),
            use_gpu=True,
        )
    )

    assert plan["model_name"] == "wd-swinv2-tagger-v3"
    assert plan["request"]["custom_profile"] is None
    assert plan["fetch_batch_size"] == 8
    assert "Custom ONNX model on GPU" in plan["startup_notice"]


def test_custom_model_path_with_legacy_wd_model_name_stays_wd14_compatible(tmp_path: Path):
    service = TaggingService()
    model_path, tags_path = _write_custom_tagger_files(tmp_path)
    request = TagRequest(
        model_name="wd-eva02-large-tagger-v3",
        model_path=str(model_path),
        tags_path=str(tags_path),
        use_gpu=False,
    )

    service._validate_tag_request(request)
    plan = _build_custom_runtime_plan(request)

    assert plan["model_name"] == "wd-swinv2-tagger-v3"


def test_custom_wd14_runtime_plan_ignores_mutable_default_model(monkeypatch, tmp_path: Path):
    import services.tagging_service as tagging_service_module

    monkeypatch.setattr(tagging_service_module, "DEFAULT_TAGGER_MODEL", "camie-tagger-v2")
    model_path, tags_path = _write_custom_tagger_files(tmp_path)

    plan = _build_custom_runtime_plan(
        TagRequest(
            model_name="custom",
            custom_profile="wd14",
            model_path=str(model_path),
            tags_path=str(tags_path),
            use_gpu=True,
        )
    )

    assert plan["model_name"] == "wd-swinv2-tagger-v3"


def test_runtime_plan_uses_custom_camie_profile_for_local_onnx(tmp_path: Path):
    service = TaggingService()
    model_path, tags_path = _write_custom_tagger_files(tmp_path, profile="camie-tagger-v2")
    request = TagRequest(
        model_name="custom",
        custom_profile="camie-tagger-v2",
        model_path=str(model_path),
        tags_path=str(tags_path),
        use_gpu=False,
    )

    service._validate_tag_request(request)
    plan = _build_custom_runtime_plan(request)

    assert plan["model_name"] == "camie-tagger-v2"
    assert plan["fetch_batch_size"] <= 64
    assert "Custom ONNX model on CPU" in plan["startup_notice"]


def test_runtime_plan_uses_custom_pixai_profile_for_local_onnx(tmp_path: Path):
    service = TaggingService()
    model_path, tags_path = _write_custom_tagger_files(tmp_path, profile="pixai-tagger-v0.9")
    request = TagRequest(
        model_name="custom",
        custom_profile="pixai-tagger-v0.9",
        model_path=str(model_path),
        tags_path=str(tags_path),
        use_gpu=True,
    )

    service._validate_tag_request(request)
    plan = _build_custom_runtime_plan(request)

    assert plan["model_name"] == "pixai-tagger-v0.9"
    assert "Custom ONNX model on GPU" in plan["startup_notice"]


def test_custom_camie_profile_rejects_csv_metadata_path(tmp_path: Path):
    service = TaggingService()
    model_path, _ = _write_custom_tagger_files(tmp_path, profile="camie-tagger-v2")
    csv_path = tmp_path / "selected_tags.csv"
    csv_path.write_text("id,name,category\n0,1girl,0\n", encoding="utf-8")

    try:
        service._validate_tag_request(
            TagRequest(
                model_name="custom",
                custom_profile="camie-tagger-v2",
                model_path=str(model_path),
                tags_path=str(csv_path),
            )
        )
    except HTTPException as exc:
        assert exc.status_code == 400
        assert "camie-tagger-v2" in str(exc.detail)
        assert ".json" in str(exc.detail)
    else:
        raise AssertionError("Expected Camie custom profile to reject CSV metadata")


def test_custom_pixai_profile_rejects_json_metadata_path(tmp_path: Path):
    service = TaggingService()
    model_path, _ = _write_custom_tagger_files(tmp_path, profile="pixai-tagger-v0.9")
    json_path = tmp_path / "pixai.json"
    json_path.write_text("{}", encoding="utf-8")

    try:
        service._validate_tag_request(
            TagRequest(
                model_name="custom",
                custom_profile="pixai-tagger-v0.9",
                model_path=str(model_path),
                tags_path=str(json_path),
            )
        )
    except HTTPException as exc:
        assert exc.status_code == 400
        assert "pixai-tagger-v0.9" in str(exc.detail)
        assert ".csv" in str(exc.detail)
    else:
        raise AssertionError("Expected PixAI custom profile to reject JSON metadata")


def test_custom_model_path_must_exist_before_runtime_plan(tmp_path: Path):
    service = TaggingService()
    missing_model_path = tmp_path / "missing.onnx"
    tags_path = tmp_path / "selected_tags.csv"
    tags_path.write_text("id,name,category\n0,1girl,0\n", encoding="utf-8")

    try:
        service._validate_tag_request(
            TagRequest(
                model_name="custom",
                model_path=str(missing_model_path),
                tags_path=str(tags_path),
            )
        )
    except HTTPException as exc:
        assert exc.status_code == 400
        assert "model path is invalid" in str(exc.detail)
        assert "File does not exist" in str(exc.detail)
    else:
        raise AssertionError("Expected missing custom model_path to be rejected")


def test_explicit_custom_tags_path_must_exist(tmp_path: Path):
    service = TaggingService()
    model_path = tmp_path / "custom.onnx"
    model_path.write_bytes(b"fake custom onnx")
    missing_tags_path = tmp_path / "missing-selected-tags.csv"

    try:
        service._validate_tag_request(
            TagRequest(
                model_name="custom",
                model_path=str(model_path),
                tags_path=str(missing_tags_path),
            )
        )
    except HTTPException as exc:
        assert exc.status_code == 400
        assert "tags/metadata path" in str(exc.detail)
        assert "File does not exist" in str(exc.detail)
    else:
        raise AssertionError("Expected missing explicit tags_path to be rejected")


def test_custom_tags_path_without_model_path_is_rejected(tmp_path: Path):
    service = TaggingService()
    tags_path = tmp_path / "selected_tags.csv"
    tags_path.write_text("id,name,category\n0,1girl,0\n", encoding="utf-8")

    try:
        service._validate_tag_request(
            TagRequest(
                model_name="wd-swinv2-tagger-v3",
                tags_path=str(tags_path),
            )
        )
    except HTTPException as exc:
        assert exc.status_code == 400
        assert "requires a Custom ONNX model_path" in str(exc.detail)
    else:
        raise AssertionError("Expected standalone tags_path to be rejected")


def test_custom_paths_are_trimmed_before_extension_and_existence_checks(tmp_path: Path):
    service = TaggingService()
    model_path, tags_path = _write_custom_tagger_files(tmp_path)
    request = TagRequest(
        model_name="custom",
        model_path=f"  {model_path}  ",
        tags_path=f"  {tags_path}  ",
    )

    service._validate_tag_request(request)

    assert request.model_path == str(model_path)
    assert request.tags_path == str(tags_path)


def test_custom_toriigate_profile_is_rejected_because_it_is_not_onnx(tmp_path: Path):
    service = TaggingService()
    model_path, tags_path = _write_custom_tagger_files(tmp_path)

    try:
        service._validate_tag_request(
            TagRequest(
                model_name="custom",
                custom_profile="toriigate-0.5",
                model_path=str(model_path),
                tags_path=str(tags_path),
            )
        )
    except HTTPException as exc:
        assert exc.status_code == 400
        assert "not an ONNX tagger" in str(exc.detail)
    else:
        raise AssertionError("Expected ToriiGate custom profile to be rejected")


def test_import_tags_overwrite_uses_shared_batch_writer_and_refreshes_tag_cache(test_db, tmp_path: Path):
    image_path = tmp_path / "import-overwrite.png"
    Image.new("RGB", (32, 32), color="white").save(image_path)
    image_id = db.add_image(path=str(image_path), filename=image_path.name, metadata_json="{}")
    db.add_tags(image_id, [{"tag": "old_tag", "confidence": 0.1}])

    # Prime cache so the test verifies invalidation, not just first-read behavior.
    cached_before = db.get_all_tags()
    assert any(item["tag"] == "old_tag" for item in cached_before)

    service = TaggingService()
    result = service.import_tags(
        TagImportRequest(
            images=[
                {
                    "path": str(image_path),
                    "filename": image_path.name,
                    "tags": [
                        {"tag": "new_tag", "confidence": 0.8},
                        {"tag": "new_tag", "confidence": 0.9},
                    ],
                }
            ],
            overwrite=True,
        )
    )

    assert result == {
        "imported": 1,
        "skipped": 0,
        "not_found": 0,
        "ambiguous": 0,
        "already_tagged": 0,
        "duplicate": 0,
    }

    tags_after = db.get_image_tags(image_id)
    # Imported rows carry source='manual' so pipeline re-tags never clobber them.
    assert tags_after == [{"tag": "new_tag", "confidence": 0.9, "source": "manual", "category": None}]

    with db.get_db() as conn:
        row = conn.execute(
            "SELECT content_fingerprint FROM images WHERE id = ?",
            (image_id,),
        ).fetchone()
    assert row["content_fingerprint"]

    cached_after = db.get_all_tags()
    assert any(item["tag"] == "new_tag" for item in cached_after)
    assert not any(item["tag"] == "old_tag" for item in cached_after)


def test_import_and_export_tags_preserves_ai_caption(test_db, tmp_path: Path):
    image_path = tmp_path / "import-caption.png"
    Image.new("RGB", (32, 32), color="white").save(image_path)
    image_id = db.add_image(path=str(image_path), filename=image_path.name, metadata_json="{}")

    service = TaggingService()
    result = service.import_tags(
        TagImportRequest(
            images=[
                {
                    "path": str(image_path),
                    "filename": image_path.name,
                    "ai_caption": "a natural language caption for LoRA training",
                    "tags": [{"tag": "caption_tag", "confidence": 0.8}],
                }
            ],
            overwrite=True,
        )
    )

    assert result == {
        "imported": 1,
        "skipped": 0,
        "not_found": 0,
        "ambiguous": 0,
        "already_tagged": 0,
        "duplicate": 0,
    }
    assert db.get_image_by_id(image_id)["ai_caption"] == "a natural language caption for LoRA training"

    exported = service.export_tags()
    row = next(item for item in exported["images"] if item["filename"] == image_path.name)
    assert row["ai_caption"] == "a natural language caption for LoRA training"


def test_import_tags_skips_duplicate_rows_for_same_image_when_not_overwriting(test_db, tmp_path: Path):
    image_path = tmp_path / "import-duplicate-skip.png"
    Image.new("RGB", (32, 32), color="white").save(image_path)
    image_id = db.add_image(path=str(image_path), filename=image_path.name, metadata_json="{}")

    service = TaggingService()
    result = service.import_tags(
        TagImportRequest(
            images=[
                {
                    "path": str(image_path),
                    "filename": image_path.name,
                    "tags": [{"tag": "first_tag", "confidence": 0.6}],
                },
                {
                    "path": str(image_path),
                    "filename": image_path.name,
                    "tags": [{"tag": "second_tag", "confidence": 0.7}],
                },
            ],
            overwrite=False,
        )
    )

    assert result == {
        "imported": 1,
        "skipped": 1,
        "not_found": 0,
        "ambiguous": 0,
        "already_tagged": 0,
        "duplicate": 1,
    }
    assert db.get_image_tags(image_id) == [
        {"tag": "first_tag", "confidence": 0.6, "source": "manual", "category": None}
    ]


class _DeadWorker:
    def is_alive(self) -> bool:
        return False


class _FailingBackgroundTasks:
    def add_task(
        self, func: object, *args: object, **kwargs: object
    ) -> None:
        del func, args, kwargs
        raise RuntimeError("background scheduler unavailable")


class _StoppingWorker:
    def __init__(self):
        self._alive = True

    def is_alive(self) -> bool:
        return self._alive

    def join(self, timeout=None) -> None:
        self._alive = False

    def terminate(self) -> None:
        self._alive = False

    def kill(self) -> None:
        self._alive = False


class _FakeCancelEvent:
    def __init__(self):
        self.was_set = False

    def set(self) -> None:
        self.was_set = True


class _SetupProgressQueue:
    def __init__(
        self, close_error: Exception | None, join_error: Exception | None
    ) -> None:
        self.close_error = close_error
        self.join_error = join_error
        self.close_calls = 0
        self.join_calls = 0

    def close(self) -> None:
        self.close_calls += 1
        if self.close_error is not None:
            raise self.close_error

    def join_thread(self) -> None:
        self.join_calls += 1
        if self.join_error is not None:
            raise self.join_error


class _FailingSetupContext:
    def __init__(
        self,
        failure_point: str,
        failure_message: str,
        progress_queue: _SetupProgressQueue,
    ) -> None:
        self.failure_point = failure_point
        self.failure_message = failure_message
        self.progress_queue = progress_queue

    def Queue(self) -> _SetupProgressQueue:
        if self.failure_point == "queue":
            raise RuntimeError(self.failure_message)
        return self.progress_queue

    def Event(self) -> _FakeCancelEvent:
        if self.failure_point == "event":
            raise RuntimeError(self.failure_message)
        return _FakeCancelEvent()

    def Process(
        self, *, target: object, args: tuple[object, ...], daemon: bool
    ) -> _DeadWorker:
        del target, args, daemon
        if self.failure_point == "process":
            raise RuntimeError(self.failure_message)
        return _DeadWorker()


class _LifecycleQueue(queue.Queue[dict[str, object]]):
    def __init__(self) -> None:
        super().__init__()
        self.closed = False
        self.joined = False

    def close(self) -> None:
        self.closed = True

    def join_thread(self) -> None:
        self.joined = True


class _BlockingStartProcess:
    def __init__(
        self,
        start_entered: threading.Event,
        release_start: threading.Event,
        cancel_event: threading.Event,
        record_event: Callable[[str], None],
    ) -> None:
        self._start_entered = start_entered
        self._release_start = release_start
        self._cancel_event = cancel_event
        self._record_event = record_event
        self._alive = False
        self._state_lock = threading.Lock()

    def start(self) -> None:
        self._record_event("start_entered")
        self._start_entered.set()
        if not self._release_start.wait(2.0):
            raise TimeoutError("Test did not release the worker start gate")
        with self._state_lock:
            self._alive = True
        self._record_event("start_returned")

    def is_alive(self) -> bool:
        with self._state_lock:
            if self._cancel_event.is_set():
                self._alive = False
            return self._alive

    def join(self, timeout: float) -> None:
        del timeout
        self.is_alive()

    def terminate(self) -> None:
        with self._state_lock:
            self._alive = False

    def kill(self) -> None:
        with self._state_lock:
            self._alive = False


class _StartFailureProcess:
    def start(self) -> None:
        raise RuntimeError("process start denied")

    def is_alive(self) -> bool:
        return False

    def join(self, timeout: float) -> None:
        del timeout


class _StartBoundaryContext:
    def __init__(
        self,
        progress_queue: _LifecycleQueue,
        cancel_event: threading.Event,
        worker_process: object,
    ) -> None:
        self.progress_queue = progress_queue
        self.cancel_event = cancel_event
        self.worker_process = worker_process

    def Queue(self) -> _LifecycleQueue:
        return self.progress_queue

    def Event(self) -> threading.Event:
        return self.cancel_event

    def Process(
        self, *, target: object, args: tuple[object, ...], daemon: bool
    ) -> object:
        del target, args, daemon
        return self.worker_process


class _ObservedServiceLock:
    def __init__(self, cancel_thread_name: str) -> None:
        self._lock = threading.Lock()
        self._cancel_thread_name = cancel_thread_name
        self.cancel_attempted = threading.Event()
        self.cancel_lock_observations: list[bool] = []

    def __enter__(self) -> "_ObservedServiceLock":
        if threading.current_thread().name == self._cancel_thread_name:
            self.cancel_lock_observations.append(self._lock.locked())
            self.cancel_attempted.set()
        self._lock.acquire()
        return self

    def __exit__(
        self, error_type: object, error: object, traceback: object
    ) -> None:
        del error_type, error, traceback
        self._lock.release()


def _build_running_setup_service(run_id: int) -> TaggingService:
    service = TaggingService()
    service._active_run_id = run_id
    service._progress = _build_tag_progress_state(
        "running",
        current=2,
        total=5,
        tagged=1,
        errors=1,
        message="Preparing tagger...",
        run_id=run_id,
    )
    return service


def test_start_tagging_recovers_from_stale_cancelling_state_when_worker_is_dead():
    service = TaggingService()
    service.set_tagger_getter(lambda **kwargs: object())
    service._progress = _build_tag_progress_state(
        "cancelling",
        current=3,
        total=10,
        tagged=2,
        errors=1,
        message="Cancelling... (3/10)",
    )
    service._worker_process = _DeadWorker()

    background_tasks = BackgroundTasks()
    result = service.start_tagging(
        TagRequest(
            model_name="wd-swinv2-tagger-v3",
            use_gpu=False,
        ),
        background_tasks,
    )

    progress = service.get_progress()
    assert result["status"] == "started"
    assert progress["status"] == "running"
    assert "Preparing" in progress["message"]
    assert len(background_tasks.tasks) == 1


def test_start_tagging_still_rejects_when_worker_is_actually_alive():
    service = TaggingService()
    service.set_tagger_getter(lambda **kwargs: object())
    service._progress = _build_tag_progress_state("running", current=1, total=10, message="Tagging...")
    service._worker_process = _StoppingWorker()

    try:
        service.start_tagging(
            TagRequest(
                model_name="wd-swinv2-tagger-v3",
                use_gpu=False,
            ),
            BackgroundTasks(),
        )
    except HTTPException as exc:
        # 409 Conflict: busy responses are aligned across gallery tag,
        # smart tag, and the VLM caption batch.
        assert exc.status_code == 409
        assert exc.detail == "Tagging already in progress"
    else:
        raise AssertionError("Expected start_tagging() to reject a live worker")


def test_start_tagging_rejects_terminal_progress_while_child_is_alive() -> None:
    service = TaggingService()
    service.set_tagger_getter(lambda **kwargs: object())
    service._active_run_id = 4
    service._progress = _build_tag_progress_state(
        "done",
        current=6,
        total=6,
        tagged=6,
        message="Completed",
        run_id=4,
    )
    service._worker_process = _StoppingWorker()
    background_tasks = BackgroundTasks()

    assert service.is_worker_active() is True
    with pytest.raises(HTTPException) as exc_info:
        service.start_tagging(
            TagRequest(model_name="wd-swinv2-tagger-v3", use_gpu=False),
            background_tasks,
        )

    assert exc_info.value.status_code == 409
    assert exc_info.value.detail == "Tagging already in progress"
    assert service._active_run_id == 4
    assert service.get_progress()["status"] == "done"
    assert len(background_tasks.tasks) == 0


def test_background_scheduling_failure_releases_pending_claim() -> None:
    service = TaggingService()
    service.set_tagger_getter(lambda **kwargs: object())
    request = TagRequest(model_name="wd-swinv2-tagger-v3", use_gpu=False)

    with pytest.raises(RuntimeError, match="background scheduler unavailable"):
        service.start_tagging(request, _FailingBackgroundTasks())

    failed_progress = service.get_progress()
    assert failed_progress["status"] == "error"
    assert failed_progress["message"] == (
        "Failed to schedule tagging background task: "
        "background scheduler unavailable"
    )
    assert service._pending_run_id is None

    next_tasks = BackgroundTasks()
    result = service.start_tagging(request, next_tasks)
    assert result["status"] == "started"
    assert service._pending_run_id == service._active_run_id == 2
    assert len(next_tasks.tasks) == 1


def test_cancel_tagging_marks_run_cancelled_once_worker_stops():
    service = TaggingService()
    service._progress = _build_tag_progress_state(
        "running",
        current=4,
        total=12,
        tagged=3,
        errors=1,
        message="Tagging...",
    )
    service._worker_process = _StoppingWorker()
    service._worker_cancel_event = _FakeCancelEvent()

    result = service.cancel_tagging()
    progress = service.get_progress()

    assert result["status"] in {"cancelling", "cancelled"}
    assert service._worker_cancel_event is None
    assert service._worker_process is None
    assert progress["status"] == "cancelled"
    assert progress["current"] == 4
    assert progress["total"] == 12
    assert "cancelled" in progress["message"].lower()


def test_cancel_tagging_invalidates_pending_run_when_worker_not_yet_spawned():
    """Regression for the cancel-vs-spawn race: if the user cancels between
    start_tagging queueing the FastAPI background task and _run_tagging_job
    actually spawning the worker process (i.e. _worker_process is still None),
    cancel_tagging must finalize 'cancelled' immediately AND bump
    _active_run_id so the pending background task aborts when it eventually
    executes. Without the bump, _run_tagging_job's `run_id == _active_run_id`
    branch would clobber progress back to 'running' and spawn a worker that
    nobody can cancel.
    """
    service = TaggingService()
    service._active_run_id = 5
    service._progress = _build_tag_progress_state(
        "running",
        current=0,
        total=0,
        message="Preparing tagger...",
        run_id=5,
    )
    service._worker_process = None
    service._worker_cancel_event = None
    service._cancel_requested = False

    result = service.cancel_tagging()
    progress = service.get_progress()

    assert result["status"] == "cancelled"
    assert progress["status"] == "cancelled"
    assert "cancelled" in progress["message"].lower()
    assert service._active_run_id > 5, (
        "active_run_id must be bumped so the pending _run_tagging_job aborts"
    )
    assert service._cancel_requested is False, (
        "_cancel_requested must not leak into the next run"
    )


def test_cancelled_accepted_pending_task_cannot_revive() -> None:
    service = TaggingService()
    service.set_tagger_getter(lambda **kwargs: object())
    background_tasks = BackgroundTasks()
    request = TagRequest(model_name="wd-swinv2-tagger-v3", use_gpu=False)

    service.start_tagging(request, background_tasks)
    accepted_run_id = service._active_run_id
    pending_task = background_tasks.tasks[0]
    result = service.cancel_tagging()

    with patch.object(
        service,
        "_build_runtime_plan",
        side_effect=AssertionError("cancelled pending task reached runtime planning"),
    ) as build_runtime_plan:
        pending_task.func(*pending_task.args, **pending_task.kwargs)

    build_runtime_plan.assert_not_called()
    assert result["status"] == "cancelled"
    assert service._active_run_id > accepted_run_id
    assert service._pending_run_id is None
    assert service.get_progress()["status"] == "cancelled"


def test_reset_accepted_pending_task_invalidates_it_before_idle() -> None:
    service = TaggingService()
    service.set_tagger_getter(lambda **kwargs: object())
    background_tasks = BackgroundTasks()
    request = TagRequest(model_name="wd-swinv2-tagger-v3", use_gpu=False)

    service.start_tagging(request, background_tasks)
    accepted_run_id = service._active_run_id
    pending_task = background_tasks.tasks[0]
    result = service.reset_progress()

    with patch.object(
        service,
        "_build_runtime_plan",
        side_effect=AssertionError("reset pending task reached runtime planning"),
    ) as build_runtime_plan:
        pending_task.func(*pending_task.args, **pending_task.kwargs)

    build_runtime_plan.assert_not_called()
    assert result["status"] == "reset"
    assert service._active_run_id > accepted_run_id
    assert service._pending_run_id is None
    assert service.get_progress()["status"] == "idle"


def test_run_tagging_job_aborts_when_run_id_was_invalidated_by_pre_spawn_cancel():
    """Companion regression: when _run_tagging_job finally executes after the
    pre-spawn cancellation, it must take the should_abort path because run_id
    no longer matches _active_run_id. Progress must stay 'cancelled' instead
    of being overwritten back to 'running', and no worker process may be
    bound to the service.
    """
    service = TaggingService()
    service.set_tagger_getter(lambda **kwargs: object())

    pending_run_id = 5
    service._active_run_id = pending_run_id + 1
    service._pending_run_id = pending_run_id
    service._progress = _build_tag_progress_state(
        "cancelled",
        current=0,
        total=0,
        message="Tagging cancelled at 0/0.",
        run_id=pending_run_id,
    )
    service._worker_process = None
    service._worker_cancel_event = None
    service._cancel_requested = False

    request = TagRequest(model_name="wd-swinv2-tagger-v3", use_gpu=False)

    with patch.object(service, "_build_runtime_plan") as build_runtime_plan, patch(
        "services.tagging_service.multiprocessing.get_context"
    ) as get_context:
        service._run_tagging_job(request, run_id=pending_run_id)

    build_runtime_plan.assert_not_called()
    get_context.assert_not_called()
    progress = service.get_progress()
    assert progress["status"] == "cancelled", (
        "abort path must not clobber the cancelled progress"
    )
    assert progress["run_id"] == pending_run_id
    assert service._worker_process is None
    assert service._pending_run_id is None


@pytest.mark.parametrize(
    ("failure_point", "expected_stage"),
    [
        ("runtime_plan", "building the runtime plan"),
        ("context", "creating the multiprocessing context"),
        ("queue", "creating the worker progress queue"),
        ("event", "creating the worker cancellation event"),
        ("process", "constructing the worker process"),
    ],
)
def test_worker_setup_failure_publishes_stage_specific_terminal_error(
    failure_point: str, expected_stage: str
) -> None:
    run_id = 11
    failure_message = f"setup boom: {failure_point}"
    service = _build_running_setup_service(run_id)
    service._pending_run_id = run_id
    progress_queue = _SetupProgressQueue(None, None)
    context = _FailingSetupContext(
        failure_point, failure_message, progress_queue
    )
    request = TagRequest(model_name="wd-swinv2-tagger-v3", use_gpu=False)
    runtime_plan = {"model_name": "wd-swinv2-tagger-v3"}

    build_side_effect = (
        RuntimeError(failure_message) if failure_point == "runtime_plan" else None
    )
    context_side_effect = (
        RuntimeError(failure_message) if failure_point == "context" else None
    )
    with patch.object(
        service,
        "_build_runtime_plan",
        return_value=runtime_plan,
        side_effect=build_side_effect,
    ), patch(
        "services.tagging_service.multiprocessing.get_context",
        return_value=context,
        side_effect=context_side_effect,
    ):
        service._run_tagging_job(request, run_id=run_id, library_id="lib_own")

    progress = service.get_progress()
    assert progress["status"] == "error"
    assert progress["library_id"] == "lib_own", "a page in another library names it"
    assert progress["run_id"] == run_id
    assert progress["current"] == 2
    assert progress["total"] == 5
    assert progress["tagged"] == 1
    assert progress["errors"] == 1
    assert progress["message"] == (
        f"Tagging worker setup failed while {expected_stage}: {failure_message}. "
        "The run did not start. Check available system resources and the backend "
        "log, then start tagging again."
    )
    expected_cleanup_calls = 1 if failure_point in {"event", "process"} else 0
    assert progress_queue.close_calls == expected_cleanup_calls
    assert progress_queue.join_calls == expected_cleanup_calls
    assert service._worker_process is None
    assert service._worker_cancel_event is None
    assert service._pending_run_id is None


def test_worker_setup_cleanup_failures_preserve_original_terminal_error() -> None:
    run_id = 12
    setup_error = "process constructor unavailable"
    service = _build_running_setup_service(run_id)
    service._pending_run_id = run_id
    progress_queue = _SetupProgressQueue(
        RuntimeError("queue close failed"),
        RuntimeError("queue join failed"),
    )
    context = _FailingSetupContext("process", setup_error, progress_queue)
    request = TagRequest(model_name="wd-swinv2-tagger-v3", use_gpu=False)

    with patch.object(
        service,
        "_build_runtime_plan",
        return_value={"model_name": "wd-swinv2-tagger-v3"},
    ), patch(
        "services.tagging_service.multiprocessing.get_context",
        return_value=context,
    ):
        service._run_tagging_job(request, run_id=run_id)

    progress = service.get_progress()
    assert progress["status"] == "error"
    assert progress["message"] == (
        "Tagging worker setup failed while constructing the worker process: "
        f"{setup_error}. The run did not start. Check available system resources "
        "and the backend log, then start tagging again."
    )
    assert progress_queue.close_calls == 1
    assert progress_queue.join_calls == 1
    assert service._pending_run_id is None


def test_cancel_waits_for_bound_worker_start_boundary() -> None:
    run_id = 13
    service = _build_running_setup_service(run_id)
    service._pending_run_id = run_id
    progress_queue = _LifecycleQueue()
    cancel_event = threading.Event()
    start_entered = threading.Event()
    release_start = threading.Event()
    cancel_returned = threading.Event()
    cancel_thread_name = "tag-cancel-boundary-test"
    observed_service_lock = _ObservedServiceLock(cancel_thread_name)
    service._lock = observed_service_lock
    event_order: list[str] = []
    event_order_lock = threading.Lock()
    cancel_results: list[dict[str, object]] = []
    thread_errors: list[Exception] = []

    def record_event(event_name: str) -> None:
        with event_order_lock:
            event_order.append(event_name)

    worker_process = _BlockingStartProcess(
        start_entered,
        release_start,
        cancel_event,
        record_event,
    )
    context = _StartBoundaryContext(
        progress_queue, cancel_event, worker_process
    )
    request = TagRequest(model_name="wd-swinv2-tagger-v3", use_gpu=False)

    def run_supervisor() -> None:
        try:
            service._run_tagging_job(request, run_id=run_id)
        except Exception as error:
            thread_errors.append(error)

    def cancel_worker() -> None:
        try:
            cancel_results.append(service.cancel_tagging())
        except Exception as error:
            thread_errors.append(error)
        finally:
            record_event("cancel_returned")
            cancel_returned.set()

    supervisor_thread = threading.Thread(target=run_supervisor)
    cancel_thread = threading.Thread(
        target=cancel_worker,
        name=cancel_thread_name,
    )
    cancel_thread_started = False

    with patch.object(
        service,
        "_build_runtime_plan",
        return_value={"model_name": "wd-swinv2-tagger-v3"},
    ), patch(
        "services.tagging_service.multiprocessing.get_context",
        return_value=context,
    ):
        try:
            supervisor_thread.start()
            assert start_entered.wait(2.0)
            cancel_thread.start()
            cancel_thread_started = True
            assert observed_service_lock.cancel_attempted.wait(2.0)
            assert observed_service_lock.cancel_lock_observations == [True]
            assert cancel_returned.is_set() is False
        finally:
            release_start.set()
            if cancel_thread_started:
                cancel_thread.join(3.0)
            supervisor_thread.join(3.0)

    assert supervisor_thread.is_alive() is False
    assert cancel_thread.is_alive() is False
    assert thread_errors == []
    assert cancel_results == [{"status": "cancelled", "message": "Tagging cancelled"}]
    assert event_order.index("start_returned") < event_order.index("cancel_returned")
    assert service.get_progress()["status"] == "cancelled"
    assert progress_queue.closed is True
    assert progress_queue.joined is True
    assert service._pending_run_id is None


def test_process_start_failure_keeps_existing_error_and_cleanup_behavior() -> None:
    run_id = 14
    service = _build_running_setup_service(run_id)
    service._pending_run_id = run_id
    progress_queue = _LifecycleQueue()
    context = _StartBoundaryContext(
        progress_queue,
        threading.Event(),
        _StartFailureProcess(),
    )
    request = TagRequest(model_name="wd-swinv2-tagger-v3", use_gpu=False)

    with patch.object(
        service,
        "_build_runtime_plan",
        return_value={"model_name": "wd-swinv2-tagger-v3"},
    ), patch(
        "services.tagging_service.multiprocessing.get_context",
        return_value=context,
    ):
        service._run_tagging_job(request, run_id=run_id)

    progress = service.get_progress()
    assert progress["status"] == "error"
    assert progress["message"] == "Error monitoring tagging worker: process start denied"
    assert service._worker_process is None
    assert service._worker_cancel_event is None
    assert progress_queue.closed is True
    assert progress_queue.joined is True
    assert service._pending_run_id is None


def test_pre_cancelled_worker_never_constructs_or_loads_tagger(monkeypatch) -> None:
    monkeypatch.setenv("SD_IMAGE_SORTER_E2E_FAKE_TAGGER", "0")
    progress_queue: queue.Queue[dict[str, object]] = queue.Queue()
    cancel_event = threading.Event()
    cancel_event.set()
    payload = {
        "request": {
            "model_name": "wd-swinv2-tagger-v3",
            "use_gpu": False,
        },
        "model_name": "wd-swinv2-tagger-v3",
        "effective_use_gpu": False,
    }

    with patch("tagger.get_tagger") as get_tagger:
        tagging_service._tagging_worker_main(payload, progress_queue, cancel_event)

    messages: list[dict[str, object]] = []
    while True:
        try:
            messages.append(progress_queue.get_nowait())
        except queue.Empty:
            break

    get_tagger.assert_not_called()
    assert [message["status"] for message in messages] == ["cancelled"]
    assert messages[0]["message"] == "Tagging cancelled before processing images"


def test_e2e_fake_tagger_completes_without_downloading_real_model(test_db, monkeypatch, tmp_path: Path):
    image_path = tmp_path / "fake-tagger.png"
    Image.new("RGB", (16, 16), color=(120, 80, 40)).save(image_path)
    image_id = db.add_image(str(image_path), image_path.name, metadata_json="{}")

    # Defensively confirm the test_db fixture is what's actually being written.
    # If patching ever regresses we want pytest to fail loudly here, not
    # silently leak rows into the user's production data/images.db.
    assert "test_" in db.DATABASE_PATH or "tmp" in db.DATABASE_PATH, (
        f"test_db fixture did not patch DATABASE_PATH; got {db.DATABASE_PATH!r}. "
        "Refusing to run the tagging worker against a possibly-real DB."
    )

    monkeypatch.setenv("SD_IMAGE_SORTER_E2E_FAKE_TAGGER", "1")
    monkeypatch.setattr(tagging_service, "verify_image_readable", lambda path: (True, None))

    payload = {
        "request": {
            "model_name": "wd-swinv2-tagger-v3",
            "image_ids": [image_id],
            "retag_all": False,
            "use_gpu": False,
        },
        "model_name": "wd-swinv2-tagger-v3",
        "effective_use_gpu": False,
        "fetch_batch_size": 2,
    }
    ctx = multiprocessing.get_context("spawn")
    progress_queue = ctx.Queue()
    cancel_event = ctx.Event()

    try:
        tagging_service._tagging_worker_main(payload, progress_queue, cancel_event)
        messages = []
        while True:
            try:
                messages.append(progress_queue.get(timeout=5))
            except queue.Empty:
                break
    finally:
        progress_queue.close()
        progress_queue.join_thread()

    assert messages[-1]["status"] == "done"
    assert messages[-1]["tagged"] == 1
    stored = db.get_image_tags(image_id)
    assert any(tag["tag"] == "e2e_fixture" for tag in stored)


def test_stale_worker_progress_cannot_override_newer_run_state():
    service = TaggingService()
    service._progress = _build_tag_progress_state(
        "running",
        current=1,
        total=8,
        tagged=1,
        message="New run still active",
        run_id=2,
    )
    service._active_run_id = 2

    service._apply_worker_progress(
        _build_tag_progress_state(
            "cancelled",
            current=8,
            total=8,
            tagged=8,
            message="Old run cancelled",
            run_id=1,
        ),
        run_id=1,
    )

    progress = service.get_progress()
    assert progress["run_id"] == 2
    assert progress["status"] == "running"
    assert progress["message"] == "New run still active"


def test_tag_request_thresholds_resolve_to_model_defaults():
    """Unset thresholds must resolve to the CHOSEN model's registry defaults.

    Regression: TagRequest hardcoded 0.35/0.85 as Field defaults, so a raw
    API call that omitted thresholds silently crushed camie's 0.62/0.78.
    """
    from services.tagging_service import TagRequest, resolve_request_thresholds

    req = TagRequest()
    assert req.threshold is None
    assert req.character_threshold is None

    resolved = resolve_request_thresholds("camie-tagger-v2", None, None)
    assert resolved == (0.62, 0.78)

    # Explicit values are never overridden.
    assert resolve_request_thresholds("camie-tagger-v2", 0.5, 0.9) == (0.5, 0.9)

    # Unknown model falls back to the historical WD14 defaults.
    assert resolve_request_thresholds("not-a-model", None, None) == (0.35, 0.85)
