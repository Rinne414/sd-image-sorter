"""
Pytest configuration and fixtures for SD Image Sorter tests.

Provides:
- Test database fixture with temporary file
- Mock image fixtures
- Test client fixture
- Common test utilities
"""
import os
import sys
import json
import shutil
import tempfile
import time
import uuid
from pathlib import Path
from typing import Generator, Dict

import pytest
from fastapi.testclient import TestClient

# Add parent directory to path for imports
sys.path.insert(0, str(Path(__file__).parent.parent))
os.environ.setdefault("SD_IMAGE_SORTER_SCAN_METADATA_EXECUTOR", "thread")
# Force the mirror selector to skip network probes during tests by selecting
# the official endpoints. test_mirror_selector.py overrides this per-test
# via monkeypatch when it needs to exercise the probe path.
os.environ.setdefault("SD_IMAGE_SORTER_PYPI_MIRROR", "official")
os.environ.setdefault("SD_IMAGE_SORTER_TORCH_CUDA_MIRROR", "official")

# Every data path goes to a temporary folder before the backend is imported, so
# a test without its own database cannot write to the real library. Paste tests
# had been adding rows to it on every run (tests/test_data_isolation.py).
_SESSION_DATA = Path(tempfile.mkdtemp(prefix="sd-sorter-test-data-"))
for _name, _relative in (
    ("SD_IMAGE_SORTER_DATA_DIR", ""),
    ("SD_IMAGE_SORTER_DB_PATH", "images.db"),
    ("SD_IMAGE_SORTER_CONFIG_DIR", "config"),
    ("SD_IMAGE_SORTER_STATE_DIR", "state"),
    ("SD_IMAGE_SORTER_TMP_DIR", "tmp"),
    ("SD_IMAGE_SORTER_UPDATE_DIR", "update"),
    ("SD_IMAGE_SORTER_THUMBNAIL_DIR", "thumbnails"),
    ("SD_IMAGE_SORTER_OUTPUT_DIR", "output"),
    ("SD_IMAGE_SORTER_FAVORITES_PATH", "favorites"),
    ("SD_IMAGE_SORTER_CACHE_DIR", "cache"),
    ("SD_IMAGE_SORTER_LOG_FILE_PATH", "logs/backend.log"),
):
    os.environ[_name] = str(_SESSION_DATA / _relative)

# Windows + conda can accumulate a PATH longer than the 32767-char env var
# limit. When unittest.mock.patch.dict tries to restore the original env on
# teardown it raises ValueError, which cascades into test pollution (the
# test_client fixture's DATABASE_PATH restore runs inside the patch.dict
# context, so a crash there leaves a stale path for subsequent tests).
# Truncating PATH to a safe length at import time prevents the cascade.
if os.name == "nt" and len(os.environ.get("PATH", "")) > 30000:
    _original_path_entries = os.environ["PATH"].split(os.pathsep)
    _truncated = []
    _length = 0
    for _entry in _original_path_entries:
        if _length + len(_entry) + 1 > 30000:
            break
        _truncated.append(_entry)
        _length += len(_entry) + 1
    os.environ["PATH"] = os.pathsep.join(_truncated)


@pytest.hookimpl(trylast=True)  # after the tmp_path plugin has set itself up
def pytest_configure(config):
    """Choose pytest's tmp_path root before collection imports the backend.

    Importing the backend points ``tempfile`` at the project's ``data/tmp``
    (``config.configure_runtime_temp_env``). A run without xdist picks its
    basetemp on first use, after that import, so every ``tmp_path`` would land
    inside ``data/``; the xdist controller picks it up front, as done here.
    """
    config._tmp_path_factory.getbasetemp()


def pytest_unconfigure(config):
    shutil.rmtree(_SESSION_DATA, ignore_errors=True)


# ============================================================================
# Similarity index isolation
# ============================================================================

@pytest.fixture(autouse=True)
def _isolate_similarity_index_dir(tmp_path, monkeypatch):
    """Persist the similarity vector cache to a per-test temp dir, never the real
    STATE_DIR.

    similarity.py persists its exact vector cache under ``get_state_dir()``.
    Without isolation, tests would write into the user's real state directory and
    could even cross-contaminate when two different test databases happen to share
    the cheap ``(count, max_id)`` signature. Redirect only similarity's persist
    dir (config.get_state_dir is untouched) to this test's tmp_path.
    """
    try:
        import similarity
    except Exception:
        return
    monkeypatch.setattr(similarity, "get_state_dir", lambda: str(tmp_path))


@pytest.fixture(autouse=True)
def recycle_bin(tmp_path, monkeypatch):
    """No test reaches the real Recycle Bin: what would go there lands in this folder.

    Tests that look at the call itself still patch ``move_file_to_trash``.
    """
    send2trash = pytest.importorskip("send2trash")
    folder = tmp_path / "recycle-bin"

    def fake(path):
        for one in path if isinstance(path, (list, tuple)) else [path]:
            source = Path(one)
            folder.mkdir(exist_ok=True)
            # The end of a long name is enough; the number in front must still fit.
            shutil.move(source, folder / f"{len(list(folder.iterdir()))}-{source.name[-200:]}")

    monkeypatch.setattr(send2trash, "send2trash", fake)
    return folder


@pytest.fixture(autouse=True)
def _isolate_ai_job_queue_state(tmp_path, monkeypatch):
    """Redirect the persisted AI-job queue file to a per-test temp path.

    The tagging pipeline write-throughs its FIFO queue to STATE_DIR. Without
    isolation, constructing a pipeline service in tests would read/write the
    user's real ``data/state/ai-job-queue.json`` and could restore stale
    queued jobs into a test. Redirect only this store's path resolver, the
    same seam ``_isolate_similarity_index_dir`` uses for similarity.
    """
    try:
        from services import ai_job_queue_store
    except Exception:
        return
    path = tmp_path / "ai-job-queue.json"
    monkeypatch.setattr(ai_job_queue_store, "get_queue_state_path", lambda: path)


@pytest.fixture(autouse=True)
def _isolate_prepare_restart_marks(monkeypatch):
    """Give each test its own "restart required" set.

    Prepare records models that need an app restart in a process-wide set, so a
    test that prepares a model would otherwise leave that card reporting
    "Restart required" for every test that runs after it.
    """
    try:
        from services import model_service
    except Exception:
        return
    monkeypatch.setattr(model_service, "_pending_process_restart", set())


@pytest.fixture(autouse=True)
def _isolate_hardware_probe_cache():
    """Start every test from a cold hardware probe.

    hardware_monitor keeps probe results (and the raw CIM video-controller list
    for the whole process), so a mocked probe in one test would otherwise leak
    into the next.
    """
    try:
        import hardware_monitor
    except Exception:
        return
    hardware_monitor.invalidate_system_info_cache()


@pytest.fixture(autouse=True)
def _no_real_free_vram_probe(monkeypatch):
    """The GPU-busy check never reads this machine's card (ComfyUI may be
    using it while tests run); "unknown" keeps the GPU allowed, as before.
    Tests of the check patch the probe themselves."""
    import gpu_headroom

    monkeypatch.setattr(gpu_headroom, "_probe_free_vram_mb", lambda: None)
    gpu_headroom.clear_recent_fallbacks()


@pytest.fixture(autouse=True)
def _no_hardware_default_tagger(monkeypatch):
    """The UI's default tagger never comes from the card of the machine the
    suite runs on, nor from the taggers it has on the disk; tests of the
    choice call pick_default_tagger_model with their own hardware."""
    from services.tagging import default_model

    monkeypatch.setattr(
        default_model,
        "default_tagger_model",
        lambda: default_model.pick_default_tagger_model({}),
    )


@pytest.fixture(autouse=True)
def _no_automatic_model_source_discovery(monkeypatch):
    """The suite never looks for a ComfyUI install or the global Hugging Face
    cache on the machine it runs on (tests that exercise discovery pass their
    own env and home explicitly)."""
    monkeypatch.setenv("SD_IMAGE_SORTER_MODEL_SOURCE_DISCOVERY", "0")


@pytest.fixture(autouse=True)
def _isolate_output_dir(tmp_path, monkeypatch):
    """Saves that fall back to the built-in output folder land in tmp_path,
    never in the repository's own ``output/``."""
    import config

    monkeypatch.setattr(config, "OUTPUT_DIR", tmp_path / "app-output")
    # The custom output root lives in app-settings.json; never read or
    # write the developer's own copy.
    monkeypatch.setattr(config, "APP_SETTINGS_CONFIG_PATH", tmp_path / "app-settings.json")


@pytest.fixture(autouse=True)
def _isolate_external_model_store(tmp_path, monkeypatch):
    """Give every test an empty trusted-model index.

    The loaders ask model_external for a trusted copy (a ComfyUI install) when
    their own folder lacks a file; without isolation they would read the real
    ``CONFIG_DIR/model_sources.json`` and a developer's own index would turn a
    "missing" test into "ready".
    """
    try:
        import model_external
        import model_sources_store
    except Exception:
        return
    store = model_sources_store.ModelSourcesStore(tmp_path / "model_sources.json")
    monkeypatch.setattr(model_external, "_store_provider", lambda: store)


@pytest.fixture(autouse=True)
def _isolate_vlm_prompt_presets(tmp_path, monkeypatch):
    """Saved VLM prompt presets go to the test's own folder, never to the
    developer's ``CONFIG_DIR/vlm-prompt-presets.json``."""
    from services import vlm_prompt_presets

    monkeypatch.setattr(
        vlm_prompt_presets, "PRESETS_PATH", tmp_path / "vlm-prompt-presets.json"
    )


# ============================================================================
# Test Database Fixture
# ============================================================================

@pytest.fixture
def test_db_path(tmp_path: Path) -> Generator[Path, None, None]:
    """
    Create a temporary test database.

    Yields the path to the temporary database file.
    Database is automatically cleaned up after test.
    """
    db_path = tmp_path / "test_images.db"
    yield db_path


@pytest.fixture
def test_db(test_db_path: Path):
    """
    Initialize a test database with schema.

    Patches the database module to use the test database path.
    """
    import database as db

    # Patch the DATABASE_PATH
    original_path = db.DATABASE_PATH
    db.DATABASE_PATH = str(test_db_path)

    # Reset pragma initialization so the new DB gets proper PRAGMAs
    db._pragmas_initialized = set()

    # Re-initialize the test database
    db.init_db()

    yield db

    # Restore original path and reset pragmas for next test
    db.DATABASE_PATH = original_path
    db._pragmas_initialized = set()


@pytest.fixture
def test_db_with_images(test_db):
    """
    Test database pre-populated with sample images.
    """
    import database as db

    # Add sample images with different generators
    images = [
        {
            "path": "/test/images/comfyui_test.png",
            "filename": "comfyui_test.png",
            "generator": "comfyui",
            "prompt": "a beautiful landscape, best quality, masterpiece",
            "negative_prompt": "ugly, low quality",
            "checkpoint": "sd_xl_base_1.0.safetensors",
            "loras": ["detail_tweaker", "add_detail"],
            "width": 1024,
            "height": 768,
            "file_size": 2048000,
        },
        {
            "path": "/test/images/nai_test.png",
            "filename": "nai_test.png",
            "generator": "nai",
            "prompt": "anime girl, white hair, red eyes",
            "negative_prompt": "bad anatomy",
            "checkpoint": "nai-diffusion-3",
            "loras": [],
            "width": 832,
            "height": 1216,
            "file_size": 1536000,
        },
        {
            "path": "/test/images/webui_test.png",
            "filename": "webui_test.png",
            "generator": "webui",
            "prompt": "portrait of a woman, professional lighting",
            "negative_prompt": "blurry",
            "checkpoint": "realisticVisionV51.safetensors",
            "loras": ["epi_noiseoffset"],
            "width": 512,
            "height": 768,
            "file_size": 1024000,
        },
        {
            "path": "/test/images/forge_test.png",
            "filename": "forge_test.png",
            "generator": "forge",
            "prompt": "cyberpunk city, neon lights",
            "negative_prompt": "daylight",
            "checkpoint": "juggernautXL.safetensors",
            "loras": [],
            "width": 1024,
            "height": 1024,
            "file_size": 3072000,
        },
        {
            "path": "/test/images/unknown_test.jpg",
            "filename": "unknown_test.jpg",
            "generator": "unknown",
            "prompt": None,
            "negative_prompt": None,
            "checkpoint": None,
            "loras": [],
            "width": 800,
            "height": 600,
            "file_size": 512000,
        },
    ]

    image_ids = []
    for img in images:
        image_id = db.add_image(
            path=img["path"],
            filename=img["filename"],
            generator=img["generator"],
            prompt=img["prompt"],
            negative_prompt=img["negative_prompt"],
            checkpoint=img["checkpoint"],
            loras=img["loras"],
            width=img["width"],
            height=img["height"],
            file_size=img["file_size"],
            metadata_json="{}",
        )
        image_ids.append(image_id)

    # Add tags to first image
    db.add_tags(image_ids[0], [
        {"tag": "landscape", "confidence": 0.95},
        {"tag": "outdoor", "confidence": 0.88},
        {"tag": "general", "confidence": 0.92},
    ])

    # Add tags to second image
    db.add_tags(image_ids[1], [
        {"tag": "1girl", "confidence": 0.98},
        {"tag": "white_hair", "confidence": 0.95},
        {"tag": "red_eyes", "confidence": 0.92},
        {"tag": "sensitive", "confidence": 0.85},
    ])

    # Add tags to third image
    db.add_tags(image_ids[2], [
        {"tag": "portrait", "confidence": 0.90},
        {"tag": "woman", "confidence": 0.95},
        {"tag": "questionable", "confidence": 0.75},
    ])

    # Add tags to fourth image
    db.add_tags(image_ids[3], [
        {"tag": "cyberpunk", "confidence": 0.97},
        {"tag": "city", "confidence": 0.90},
        {"tag": "neon", "confidence": 0.88},
        {"tag": "explicit", "confidence": 0.80},
    ])

    yield {"db": test_db, "image_ids": image_ids, "images": images}


# ============================================================================
# Test Client Fixture
# ============================================================================

@pytest.fixture
def test_client(test_db):
    """
    Create a test client for the FastAPI app.

    Patches the database to use the test database.
    """
    import database as db

    # Import main app - this will initialize the database
    # We need to patch before importing
    # Set testing env vars directly instead of using patch.dict(os.environ)
    # because patch.dict's __exit__ tries to restore ALL env vars to their
    # original values, which crashes on Windows when PATH exceeds 32767 chars
    # (conda environments routinely hit this limit). The crash cascades into
    # test pollution because the DATABASE_PATH restore below never runs.
    _testing_env_keys = {"SD_SORTER_TESTING": "1", "TESTING": "1"}
    _original_env_values = {}
    for _key, _val in _testing_env_keys.items():
        _original_env_values[_key] = os.environ.get(_key)
        os.environ[_key] = _val

    try:
        # Patch database path before importing main
        original_path = db.DATABASE_PATH
        with tempfile.NamedTemporaryFile(
            suffix=".db",
            prefix="test_client_",
            dir=str(Path(test_db.DATABASE_PATH).parent),
            delete=False,
        ) as temp_db_file:
            client_db_path = Path(temp_db_file.name)

        db.DATABASE_PATH = str(client_db_path)
        db._pragmas_initialized = set()
        db.init_db()

        from main import app
        # Initialize services for testing
        from services import ImageService, TaggingService, SortingService, CensorService, SimilarityService
        from routers import images, tags, sorting, censor, similarity

        # Create service instances
        image_svc = ImageService()
        tagging_svc = TaggingService()
        sorting_svc = SortingService()
        censor_svc = CensorService()
        similarity_svc = SimilarityService()

        # Inject services into routers
        images.set_image_service(image_svc)
        tags.set_tagging_service(tagging_svc)
        sorting.set_sorting_service(sorting_svc)
        censor.set_censor_service(censor_svc)
        similarity.set_similarity_service(similarity_svc)

        # Fresh AI-job pipeline coordinator per test: the queue is stateful
        # (v3.4.1 FIFO queue), so reuse across tests would leak queued
        # entries. auto_dispatch=False keeps router tests deterministic —
        # no background dispatcher thread can start a queued job mid-test;
        # tests drive dispatch via dispatch_pending_once().
        from services.tagging_pipeline_service import (
            TaggingPipelineService,
            set_tagging_pipeline_service,
        )
        set_tagging_pipeline_service(TaggingPipelineService(auto_dispatch=False))

        # Fresh durable bulk-job registry per test so jobs created by one test
        # do not leak into another's /api/bulk-jobs list (Debt-22).
        from services.bulk_job_service import BulkJobService, set_bulk_job_service
        set_bulk_job_service(BulkJobService())
        from services.dataset_export.readiness_proof_store import (
            ReadinessProofStore,
            set_readiness_proof_store,
        )
        set_readiness_proof_store(ReadinessProofStore(
            ttl_seconds=15 * 60,
            capacity=50,
            clock=time.time,
        ))

        client = TestClient(app)
        client.test_db = db

        yield client

        # Cleanup
        set_tagging_pipeline_service(None)
        set_bulk_job_service(None)
        set_readiness_proof_store(None)
        db.DATABASE_PATH = original_path
        db._pragmas_initialized = set()
        try:
            client_db_path.unlink(missing_ok=True)
        except OSError:
            pass
    finally:
        # Restore testing env vars (runs even if yield body raises)
        for _key, _orig in _original_env_values.items():
            if _orig is None:
                os.environ.pop(_key, None)
            else:
                os.environ[_key] = _orig


@pytest.fixture
def authorize_legacy_dataset_exports(request, monkeypatch):
    """Attach a real in-process Readiness proof to legacy export test calls."""
    if "test_client" not in request.fixturenames:
        return
    test_client = request.getfixturevalue("test_client")
    from fastapi import HTTPException
    from pydantic import ValidationError

    from services.dataset_export.models import DatasetReadinessRequest
    from services.dataset_export.readiness import (
        dataset_readiness_fingerprint,
        run_dataset_readiness,
    )
    from services.dataset_export.readiness_proof_store import (
        get_readiness_proof_store,
    )

    original_post = test_client.post

    def post_with_readiness(url, *args, **kwargs):
        raw_payload = kwargs.get("json")
        headers = kwargs.get("headers") or {}
        skip_proof = headers.get("X-Test-Readiness-Proof") == "omit"
        is_export = url in {"/api/dataset/export", "/api/dataset/export/start"}
        already_authorized = isinstance(raw_payload, dict) and bool(
            raw_payload.get("readiness_report_id")
        )
        if not is_export or skip_proof or already_authorized:
            return original_post(url, *args, **kwargs)
        if not isinstance(raw_payload, dict):
            return original_post(url, *args, **kwargs)
        try:
            request = DatasetReadinessRequest.model_validate(raw_payload)
            report_id = uuid.uuid4().hex
            report = run_dataset_readiness(
                request,
                readiness_report_id=report_id,
                progress_callback=lambda _processed, _total, _message: None,
                cancellation_requested=lambda: False,
            )
        except ValidationError:
            return original_post(url, *args, **kwargs)
        except HTTPException:
            return original_post(
                "/api/dataset/readiness/start",
                json=raw_payload,
            )
        proof_store = get_readiness_proof_store()
        proof_store.publish(proof_store.prepare(
            report,
            dataset_readiness_fingerprint(request),
        ))
        kwargs["json"] = {
            **raw_payload,
            "readiness_report_id": report.report_id,
            "readiness_input_fingerprint": report.input_fingerprint,
        }
        return original_post(url, *args, **kwargs)

    monkeypatch.setattr(test_client, "post", post_with_readiness)


# ============================================================================
# Batch Move Fixture
# ============================================================================

@pytest.fixture
def svc(tmp_path, monkeypatch, test_db):
    """A SortingService whose session files and move journals live in tmp_path.

    Used by the batch-move undo and journal crash tests. A test module that
    defines its own ``svc`` fixture overrides this one.
    """
    import services.sorting_service as ss
    from services.sorting import move_journal

    monkeypatch.setattr(
        ss, "SESSION_FILE", str(tmp_path / "session.json"), raising=False
    )
    monkeypatch.setattr(
        ss, "LEGACY_SESSION_FILE", str(tmp_path / "legacy.json"), raising=False
    )
    monkeypatch.setattr(move_journal, "journal_dir", lambda: tmp_path / "runs")
    return ss.SortingService()


# ============================================================================
# Mock Fixtures
# ============================================================================

@pytest.fixture
def mock_image_file(tmp_path: Path) -> Path:
    """
    Create a mock image file for testing.
    """
    from PIL import Image

    img_path = tmp_path / "test_image.png"
    img = Image.new("RGB", (512, 512), color="red")
    img.save(img_path)

    return img_path


@pytest.fixture
def mock_comfyui_image(tmp_path: Path) -> Path:
    """
    Create a mock ComfyUI-generated image with metadata.
    """
    from PIL import Image
    from PIL.PngImagePlugin import PngInfo

    img_path = tmp_path / "comfyui_image.png"
    img = Image.new("RGB", (1024, 768), color="blue")

    # Create ComfyUI-style metadata
    workflow = {
        "1": {
            "class_type": "KSampler",
            "inputs": {
                "seed": 12345,
                "steps": 20,
                "cfg": 7.5,
                "sampler_name": "euler",
                "scheduler": "normal",
                "denoise": 1.0,
                "model": ["2", 0],
                "positive": ["3", 0],
                "negative": ["4", 0],
                "latent_image": ["5", 0]
            }
        },
        "2": {
            "class_type": "CheckpointLoaderSimple",
            "inputs": {"ckpt_name": "sd_xl_base_1.0.safetensors"}
        },
        "3": {
            "class_type": "CLIPTextEncode",
            "inputs": {
                "text": "a beautiful landscape, best quality",
                "clip": ["2", 1]
            }
        },
        "4": {
            "class_type": "CLIPTextEncode",
            "inputs": {
                "text": "ugly, low quality",
                "clip": ["2", 1]
            }
        },
        "5": {
            "class_type": "EmptyLatentImage",
            "inputs": {"width": 1024, "height": 768}
        }
    }

    metadata = PngInfo()
    metadata.add_text("prompt", json.dumps(workflow))

    img.save(img_path, pnginfo=metadata)
    return img_path


@pytest.fixture
def mock_webui_image(tmp_path: Path) -> Path:
    """
    Create a mock WebUI/A1111-generated image with metadata.
    """
    from PIL import Image
    from PIL.PngImagePlugin import PngInfo

    img_path = tmp_path / "webui_image.png"
    img = Image.new("RGB", (512, 768), color="green")

    parameters = """portrait of a woman, professional lighting
Negative prompt: blurry, low quality
Steps: 30, Sampler: DPM++ 2M Karras, CFG scale: 7.5, Seed: 987654321, Size: 512x768, Model hash: abc123, Model: realisticVisionV51, Clip skip: 2"""

    metadata = PngInfo()
    metadata.add_text("parameters", parameters)

    img.save(img_path, pnginfo=metadata)
    return img_path


@pytest.fixture
def mock_nai_image(tmp_path: Path) -> Path:
    """
    Create a mock NovelAI-generated image with metadata.
    """
    from PIL import Image
    from PIL.PngImagePlugin import PngInfo

    img_path = tmp_path / "nai_image.png"
    img = Image.new("RGB", (832, 1216), color="purple")

    comment = json.dumps({
        "prompt": "anime girl, white hair, red eyes",
        "uc": "bad anatomy, low quality",
        "steps": 28,
        "sampler": "k_euler_ancestral",
        "seed": 111222333,
        "scale": 5.0,
    })

    metadata = PngInfo()
    metadata.add_text("Comment", comment)
    metadata.add_text("Software", "NovelAI")

    img.save(img_path, pnginfo=metadata)
    return img_path


@pytest.fixture
def mock_forge_image(tmp_path: Path) -> Path:
    """
    Create a mock Forge-generated image with metadata.
    """
    from PIL import Image
    from PIL.PngImagePlugin import PngInfo

    img_path = tmp_path / "forge_image.png"
    img = Image.new("RGB", (1024, 1024), color="orange")

    parameters = """cyberpunk city, neon lights
Negative prompt: daylight
Steps: 25, Sampler: DPM++ 2M, CFG scale: 8.0, Seed: 444555666, Size: 1024x1024, Model: juggernautXL, Forge version: 0.1.0"""

    metadata = PngInfo()
    metadata.add_text("parameters", parameters)

    img.save(img_path, pnginfo=metadata)
    return img_path


# ============================================================================
# Test Utilities
# ============================================================================

def create_test_image(
    path: Path,
    width: int = 512,
    height: int = 512,
    color: str = "red",
    format: str = "PNG",
    metadata: Dict[str, str] = None
) -> Path:
    """
    Utility function to create test images with optional metadata.
    """
    from PIL import Image
    from PIL.PngImagePlugin import PngInfo

    img = Image.new("RGB", (width, height), color=color)

    if metadata and format.upper() == "PNG":
        png_info = PngInfo()
        for key, value in metadata.items():
            png_info.add_text(key, value)
        img.save(path, pnginfo=png_info)
    else:
        img.save(path, format=format)

    return path


def assert_response_success(response, expected_status: int = 200):
    """
    Assert that a response is successful.
    """
    assert response.status_code == expected_status, (
        f"Expected status {expected_status}, got {response.status_code}. "
        f"Response: {response.text}"
    )


def assert_response_error(response, expected_status: int = 400):
    """
    Assert that a response is an error.
    """
    assert response.status_code == expected_status, (
        f"Expected status {expected_status}, got {response.status_code}. "
        f"Response: {response.text}"
    )
