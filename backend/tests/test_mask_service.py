"""Phase 4 mask editor: mask CRUD/status/auto endpoints + export integration.

Masks are grayscale PNGs keyed by gallery image id (white = train, black =
ignore); absence means "train the whole image" and must never fail anything.
Export naming contract: OneTrainer = ``<stem>-masklabel.png`` beside the
exported image; kohya = ``mask/<stem>.png`` under the output folder.
"""
from __future__ import annotations

import base64
import io as _io
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent.parent))

import database as db
from ai_runtime_guard import PRIORITY_BATCH, PRIORITY_INTERACTIVE
from services import mask_service
from services.dataset_image_geometry import normalize_mask_orientation, normalized_exif_size


pytestmark = pytest.mark.usefixtures("authorize_legacy_dataset_exports")


def _data_url(mode="L", size=(32, 32), color=255):
    image = Image.new(mode, size, color=color)
    buffer = _io.BytesIO()
    image.save(buffer, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")


@pytest.fixture
def masks_dir(tmp_path, monkeypatch):
    target = tmp_path / "masks"
    monkeypatch.setattr(mask_service, "MASKS_DIR", target)
    return target


@pytest.fixture
def staged_image(test_db, tmp_path):
    src = tmp_path / "src"
    src.mkdir()
    path = src / "mask_subject.png"
    Image.new("RGB", (32, 32), color=(120, 60, 30)).save(path)
    image_id = db.add_image(path=str(path), filename="mask_subject.png")
    db.add_tags(image_id, [{"tag": "1girl", "confidence": 0.9}])
    return image_id, path


class TestMaskCrud:
    def test_put_get_delete_roundtrip(self, test_client, staged_image, masks_dir):
        image_id, _ = staged_image
        assert test_client.get(f"/api/masks/{image_id}").status_code == 404

        saved = test_client.put(f"/api/masks/{image_id}", json={"data_url": _data_url()})
        assert saved.status_code == 200, saved.text
        body = saved.json()
        assert body["saved"] is True and body["width"] == 32

        fetched = test_client.get(f"/api/masks/{image_id}")
        assert fetched.status_code == 200
        assert fetched.headers["content-type"] == "image/png"
        mask = Image.open(_io.BytesIO(fetched.content))
        assert mask.mode == "L", "masks are stored as grayscale L"

        removed = test_client.delete(f"/api/masks/{image_id}")
        assert removed.json()["removed"] is True
        assert test_client.get(f"/api/masks/{image_id}").status_code == 404

    def test_rgba_input_converts_to_grayscale(self, test_client, staged_image, masks_dir):
        image_id, _ = staged_image
        response = test_client.put(
            f"/api/masks/{image_id}", json={"data_url": _data_url(mode="RGBA", color=(255, 0, 0, 255))}
        )
        assert response.status_code == 200
        mask = Image.open(mask_service.mask_path(image_id))
        assert mask.mode == "L"

    def test_unknown_image_404(self, test_client, masks_dir):
        response = test_client.put("/api/masks/999999", json={"data_url": _data_url()})
        assert response.status_code == 404

    def test_garbage_payload_400(self, test_client, staged_image, masks_dir):
        image_id, _ = staged_image
        response = test_client.put(
            f"/api/masks/{image_id}",
            json={"data_url": "data:image/png;base64," + "A" * 64},
        )
        assert response.status_code == 400

    def test_status_endpoint(self, test_client, staged_image, masks_dir):
        image_id, _ = staged_image
        test_client.put(f"/api/masks/{image_id}", json={"data_url": _data_url()})
        response = test_client.post("/api/masks/status", json={"image_ids": [image_id, 424242]})
        assert response.status_code == 200
        masks = response.json()["masks"]
        assert masks[str(image_id)] is True
        assert masks["424242"] is False


class TestAutoMask:
    def test_missing_rembg_yields_actionable_400(self, test_client, staged_image, masks_dir, monkeypatch):
        image_id, _ = staged_image
        # Force the opt-in dependency to be absent even if the dev env has it.
        monkeypatch.setitem(sys.modules, "rembg", None)
        response = test_client.post(f"/api/masks/{image_id}/auto", json={"method": "rembg"})
        assert response.status_code == 400
        error = response.json()["error"]
        assert "Model Center" in error
        assert "pip install" not in error, "portable users cannot run pip"

    def test_unknown_method_400(self, test_client, staged_image, masks_dir):
        image_id, _ = staged_image
        response = test_client.post(f"/api/masks/{image_id}/auto", json={"method": "clipseg"})
        assert response.status_code == 400

    def test_lucida_returns_soft_preview_without_saving(
        self, test_client, staged_image, masks_dir, monkeypatch
    ):
        image_id, _ = staged_image
        calls = []

        def generate_subject_mask(image, use_gpu, **_more):
            calls.append({"size": image.size, "use_gpu": use_gpu})
            return Image.new("L", image.size, color=96)

        monkeypatch.setattr(mask_service.config, "LUCIDA_USE_GPU", False, raising=False)
        monkeypatch.setitem(
            sys.modules,
            "lucida_matting",
            SimpleNamespace(
                LucidaError=RuntimeError,
                generate_subject_mask=generate_subject_mask,
            ),
        )

        response = test_client.post(f"/api/masks/{image_id}/auto", json={"method": "lucida"})

        assert response.status_code == 200, response.text
        body = response.json()
        assert body["method"] == "lucida"
        assert body["saved"] is False
        assert calls == [{"size": (32, 32), "use_gpu": False}]
        payload = base64.b64decode(body["data_url"].split(",", 1)[1])
        preview = Image.open(_io.BytesIO(payload))
        assert preview.mode == "L"
        assert preview.getpixel((0, 0)) == 96
        assert not mask_service.has_mask(image_id)

    def test_unprepared_lucida_yields_actionable_400(
        self, test_client, staged_image, masks_dir, monkeypatch
    ):
        image_id, _ = staged_image

        class _LucidaUnavailable(RuntimeError):
            pass

        def generate_subject_mask(_image, use_gpu, **_more):
            del use_gpu
            raise _LucidaUnavailable(
                "Lucida model files are missing. Run Prepare / Download."
            )

        monkeypatch.setitem(
            sys.modules,
            "lucida_matting",
            SimpleNamespace(
                LucidaError=_LucidaUnavailable,
                generate_subject_mask=generate_subject_mask,
            ),
        )

        response = test_client.post(f"/api/masks/{image_id}/auto", json={"method": "lucida"})

        assert response.status_code == 400
        assert "Prepare / Download" in response.json()["error"]

    def test_auto_returns_preview_without_saving(self, test_client, staged_image, masks_dir, monkeypatch):
        """Stub rembg to prove the wiring: alpha channel becomes the L mask,
        returned as a data URL, and NOTHING is persisted."""
        image_id, _ = staged_image

        class _FakeRembg:
            @staticmethod
            def remove(image):
                rgba = image.convert("RGBA")
                alpha = Image.new("L", rgba.size, color=200)
                rgba.putalpha(alpha)
                return rgba

        monkeypatch.setitem(sys.modules, "rembg", _FakeRembg)
        response = test_client.post(f"/api/masks/{image_id}/auto", json={"method": "rembg"})
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["saved"] is False
        assert body["data_url"].startswith("data:image/png;base64,")
        assert not mask_service.has_mask(image_id), "auto must not persist"


class TestMaskExport:
    def _stage_three(self, tmp_path):
        src = tmp_path / "exp-src"
        src.mkdir()
        ids = []
        for index in range(1, 4):
            path = src / f"subject_{index:03d}.png"
            Image.new("RGB", (32, 32), color=(index * 40, 80, 120)).save(path)
            image_id = db.add_image(path=str(path), filename=path.name)
            db.add_tags(image_id, [{"tag": "1girl", "confidence": 0.9}])
            ids.append(image_id)
        return ids

    def test_onetrainer_masks_beside_exports_and_missing_counted(
        self, test_client, test_db, tmp_path, masks_dir
    ):
        ids = self._stage_three(tmp_path)
        # Masks for the first two only — the third must count as missing.
        for image_id in ids[:2]:
            test_client.put(f"/api/masks/{image_id}", json={"data_url": _data_url()})

        out = tmp_path / "out-ot"
        out.mkdir()
        response = test_client.post("/api/dataset/export", json={
            "image_ids": ids,
            "output_folder": str(out),
            "naming_pattern": "{filename}",
            "mask_export": "onetrainer",
        })
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["status"] == "ok"
        assert body["masks_written"] == 2
        assert body["masks_missing"] == 1
        assert (out / "subject_001-masklabel.png").exists()
        assert (out / "subject_002-masklabel.png").exists()
        assert not (out / "subject_003-masklabel.png").exists()
        mask = Image.open(out / "subject_001-masklabel.png")
        assert mask.mode == "L"

    @pytest.mark.parametrize("mode, name", [
        ("onetrainer", "subject_001-masklabel.png"), ("kohya", "mask/subject_001.png"),
    ])
    def test_masks_go_beside_the_originals_and_an_edited_text_is_kept(
        self, test_client, test_db, tmp_path, masks_dir, recycle_bin, mode, name
    ):
        ids = self._stage_three(tmp_path)[:1]
        test_client.put(f"/api/masks/{ids[0]}", json={"data_url": _data_url()})
        src = tmp_path / "exp-src"
        before = (src / "subject_001.png").read_bytes()
        (src / "subject_001.txt").write_text("by hand", encoding="utf-8")

        response = test_client.post("/api/dataset/export", json={
            "image_ids": ids, "output_folder": "", "output_mode": "beside_image",
            "overwrite_policy": "overwrite", "mask_export": mode,
        })

        assert response.status_code == 200, response.text
        body = response.json()
        assert (body["exported"], body["error_count"], body["masks_written"]) == (1, 0, 1), body
        assert (src / name).exists()
        assert (src / "subject_001.png").read_bytes() == before
        assert [path.read_text(encoding="utf-8") for path in recycle_bin.iterdir()] == ["by hand"]

    def test_a_picture_of_the_library_is_not_replaced_by_a_mask(
        self, test_client, test_db, tmp_path, masks_dir, recycle_bin
    ):
        ids = self._stage_three(tmp_path)[:1]
        test_client.put(f"/api/masks/{ids[0]}", json={"data_url": _data_url()})
        out = tmp_path / "out"
        out.mkdir()
        mine = out / "subject_001-masklabel.png"
        Image.new("RGB", (8, 8), color=(1, 2, 3)).save(mine)
        db.add_image(path=str(mine), filename=mine.name)
        before = mine.read_bytes()

        body = test_client.post("/api/dataset/export", json={
            "image_ids": ids, "output_folder": str(out), "naming_pattern": "{filename}",
            "overwrite_policy": "overwrite", "mask_export": "onetrainer",
        }).json()

        assert (body["exported"], body["error_count"]) == (0, 1), body
        assert mine.read_bytes() == before
        assert not recycle_bin.exists()

    def test_kohya_masks_in_conditioning_folder_follow_renames(
        self, test_client, test_db, tmp_path, masks_dir
    ):
        ids = self._stage_three(tmp_path)
        for image_id in ids:
            test_client.put(f"/api/masks/{image_id}", json={"data_url": _data_url()})

        out = tmp_path / "out-kohya"
        out.mkdir()
        response = test_client.post("/api/dataset/export", json={
            "image_ids": ids,
            "output_folder": str(out),
            "naming_pattern": "{trigger}_{index:03d}",
            "trigger": "mychar",
            "mask_export": "kohya",
        })
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["masks_written"] == 3
        # Mask stems must follow the RENAMED image stems, not the sources.
        for index in range(1, 4):
            assert (out / f"mychar_{index:03d}.png").exists()
            assert (out / "mask" / f"mychar_{index:03d}.png").exists()

    def test_path_source_requested_mask_is_counted_missing(self, tmp_path, masks_dir):
        from services.dataset_export.engine import export_dataset
        from services.dataset_export.models import DatasetExportRequest

        source = tmp_path / "local-source.png"
        Image.new("RGB", (32, 32), color=(120, 60, 30)).save(source)
        out = tmp_path / "out-local-mask"
        request = DatasetExportRequest(
            image_paths=[str(source)],
            output_folder=str(out),
            naming_pattern="{filename}",
            image_overrides={str(source.resolve()): "subject"},
            mask_export="kohya",
        )

        result = export_dataset(request)

        assert result.status == "ok"
        assert result.masks_written == 0
        assert result.masks_missing == 1

    def test_mask_export_none_writes_nothing(self, test_client, test_db, tmp_path, masks_dir):
        ids = self._stage_three(tmp_path)
        test_client.put(f"/api/masks/{ids[0]}", json={"data_url": _data_url()})
        out = tmp_path / "out-none"
        out.mkdir()
        response = test_client.post("/api/dataset/export", json={
            "image_ids": ids,
            "output_folder": str(out),
            "naming_pattern": "{filename}",
        })
        body = response.json()
        assert body["masks_written"] == 0 and body["masks_missing"] == 0
        assert not list(out.glob("*masklabel*")) and not (out / "mask").exists()

    def test_invalid_mask_export_400(self, test_client, test_db, tmp_path):
        ids = self._stage_three(tmp_path)
        response = test_client.post("/api/dataset/export", json={
            "image_ids": ids,
            "output_folder": str(tmp_path / "x"),
            "mask_export": "diffusers",
        })
        assert response.status_code == 400


class TestTurnedPhotos:
    """A camera writes beside the pixels how to turn the picture. The editor shows it
    turned; an export needs the mask the way the file itself is stored."""

    @pytest.fixture(params=[3, 5, 6, 8])
    def photo(self, request, test_db, tmp_path):
        exif = Image.Exif()
        exif[0x0112] = request.param
        path = tmp_path / "photo.jpg"
        Image.new("RGB", (40, 20), "white").save(path, exif=exif)
        return db.add_image(path=str(path), filename="photo.jpg"), request.param

    @staticmethod
    def _shown(orientation):
        """The mask as painted over the picture on the screen: its top left corner is left out."""
        mask = Image.new("L", normalized_exif_size((40, 20), orientation), 255)
        mask.paste(0, (0, 0, 8, 8))
        return mask

    @staticmethod
    def _url(mask):
        buffer = _io.BytesIO()
        mask.save(buffer, format="PNG")
        return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")

    def test_a_painted_mask_fits_the_file_and_comes_back_as_it_was(self, test_client, photo, masks_dir):
        image_id, orientation = photo
        shown = self._shown(orientation)

        saved = test_client.put(f"/api/masks/{image_id}", json={"data_url": self._url(shown)})

        assert saved.status_code == 200, saved.text
        stored = Image.open(mask_service.get_mask_file(image_id))
        assert stored.size == (40, 20)
        assert normalize_mask_orientation(stored, orientation).tobytes() == shown.tobytes()
        again = Image.open(_io.BytesIO(test_client.get(f"/api/masks/{image_id}").content))
        assert (again.size, again.tobytes()) == (shown.size, shown.tobytes())

    def test_the_model_sees_the_picture_upright(self, test_client, photo, masks_dir, monkeypatch):
        image_id, orientation = photo
        shown, seen = self._shown(orientation), []

        def subject_alpha(picture, **_more):
            seen.append(picture.size)
            return shown

        monkeypatch.setattr("birefnet_matting.subject_alpha", subject_alpha)

        body = test_client.post(f"/api/masks/{image_id}/auto", json={"method": "birefnet"}).json()
        mask_service.run_auto_mask_batch([image_id])

        assert seen == [shown.size, shown.size]
        preview = Image.open(_io.BytesIO(base64.b64decode(body["data_url"].split(",", 1)[1])))
        assert preview.tobytes() == shown.tobytes()
        stored = Image.open(mask_service.get_mask_file(image_id))
        assert stored.size == (40, 20)
        assert normalize_mask_orientation(stored, orientation).tobytes() == shown.tobytes()

    def test_a_mask_that_an_older_version_stored_turned_is_shown_as_it_was(self, test_client, photo, masks_dir):
        image_id, orientation = photo
        if orientation not in (5, 6, 8):
            pytest.skip("only a mask that lies crosswise can be told from its size")
        shown = self._shown(orientation)
        masks_dir.mkdir()
        shown.save(masks_dir / f"{image_id}.png")

        again = Image.open(_io.BytesIO(test_client.get(f"/api/masks/{image_id}").content))

        assert (again.size, again.tobytes()) == (shown.size, shown.tobytes())


class TestMaskAutoBatch:
    @pytest.mark.parametrize("method", ["birefnet", "lucida"])
    def test_only_the_picture_somebody_waits_for_goes_first(
        self, staged_image, masks_dir, monkeypatch, method
    ):
        """5,000 masks in the lane of a waiting user kept every other job off the card."""
        image_id, _ = staged_image
        asked = []

        def subject(picture, *_args, priority=PRIORITY_INTERACTIVE, **_more):
            asked.append(priority)
            return Image.new("L", picture.size, 200)

        monkeypatch.setattr("birefnet_matting.subject_alpha", subject)
        monkeypatch.setattr("lucida_matting.generate_subject_mask", subject)

        mask_service.generate_auto_mask(image_id, method)
        mask_service.run_auto_mask_batch([image_id], method)

        assert asked == [PRIORITY_INTERACTIVE, PRIORITY_BATCH]

    def test_a_picture_without_a_subject_keeps_no_black_mask(
        self, staged_image, masks_dir, monkeypatch
    ):
        """A black mask takes the whole picture out of the training, and "saved 1" hid it."""
        image_id, _ = staged_image
        monkeypatch.setattr(
            "birefnet_matting.subject_alpha", lambda rgb, **_more: Image.new("L", rgb.size, 0)
        )

        result = mask_service.run_auto_mask_batch([image_id])

        assert (result["saved"], result["error_count"]) == (0, 0)
        assert result["without_subject"] == [image_id]
        assert not mask_service.has_mask(image_id)
        assert mask_service.generate_auto_mask(image_id)["subject"] == "none"

    def test_lucida_batch_saves_and_skips_existing(
        self, test_client, staged_image, masks_dir, monkeypatch
    ):
        image_id, _ = staged_image
        calls = []

        def generate_subject_mask(image, use_gpu, **_more):
            del use_gpu
            calls.append(image.size)
            return Image.new("L", image.size, color=200)

        monkeypatch.setattr(mask_service.config, "LUCIDA_USE_GPU", False, raising=False)
        monkeypatch.setitem(
            sys.modules,
            "lucida_matting",
            SimpleNamespace(
                LucidaError=RuntimeError,
                generate_subject_mask=generate_subject_mask,
            ),
        )

        started = test_client.post(
            "/api/masks/auto-batch",
            json={"image_ids": [image_id], "method": "lucida", "overwrite": False},
        )
        assert started.status_code == 202, started.text
        job_id = started.json()["job_id"]
        body = None
        for _ in range(40):
            body = test_client.get(f"/api/bulk-jobs/{job_id}").json()
            if body.get("status") in {"done", "error", "cancelled"}:
                break
            import time
            time.sleep(0.05)
        assert body is not None
        assert body["status"] == "done", body
        result = body.get("result") or {}
        assert result.get("saved") == 1
        assert result.get("skipped") == 0
        assert mask_service.has_mask(image_id)
        assert calls == [(32, 32)]

        started_again = test_client.post(
            "/api/masks/auto-batch",
            json={"image_ids": [image_id], "method": "lucida", "overwrite": False},
        )
        job_id = started_again.json()["job_id"]
        for _ in range(40):
            body = test_client.get(f"/api/bulk-jobs/{job_id}").json()
            if body.get("status") in {"done", "error", "cancelled"}:
                break
            import time
            time.sleep(0.05)
        assert body["status"] == "done", body
        assert (body.get("result") or {}).get("skipped") == 1
        assert (body.get("result") or {}).get("saved") == 0
        assert calls == [(32, 32)]

    def test_auto_batch_rejects_unknown_method(self, test_client, staged_image):
        image_id, _ = staged_image
        response = test_client.post(
            "/api/masks/auto-batch",
            json={"image_ids": [image_id], "method": "nope"},
        )
        assert response.status_code == 400
