"""BiRefNet cuts subjects out: "Remove background" and the training masks use it.

"Remove background" asked SAM 3 for a "foreground subject" and got "nothing
there" for every picture, so these tests go through the endpoint and look at
the picture that comes back. The model itself is replaced by a session that
answers like the real one: logits of 1 x 1 x 1024 x 1024.
"""

from __future__ import annotations

import base64
import io

import numpy as np
import pytest
from PIL import Image

import birefnet_matting as birefnet
import config
import database as db
import pinned_download
from services import mask_service, model_service
from services.censor import background

SUBJECT = (30, 160, 60)
GROUND = (240, 240, 240)


class FakeInput:
    name = "input_image"


class FakeSession:
    """Everything left of the middle is the subject; the column in the middle is half and half."""

    def __init__(self, providers=("CPUExecutionProvider",), logits=None, error=None):
        self.providers, self.logits, self.error, self.seen = (
            list(providers),
            logits,
            error,
            [],
        )

    def get_inputs(self):
        return [FakeInput()]

    def get_providers(self):
        return self.providers

    def run(self, _outputs, feeds):
        if self.error:
            raise self.error
        self.seen.append(feeds[FakeInput.name])
        if self.logits is not None:
            return [self.logits]
        logits = np.full((1, 1, 1024, 1024), -20.0, dtype=np.float32)
        logits[..., :512] = 20.0
        return [logits]


@pytest.fixture
def installed(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DATA_DIR", tmp_path)
    monkeypatch.setattr(birefnet, "_session", None)
    monkeypatch.setattr(background, "_last", (None, None))
    birefnet.model_path().parent.mkdir(parents=True)
    birefnet.model_path().write_bytes(b"model")
    session = FakeSession()
    monkeypatch.setattr(birefnet, "_open_where_it_fits", lambda path: session)
    yield session
    birefnet.release()


@pytest.fixture
def picture(test_db, tmp_path):
    path = tmp_path / "half.png"
    image = Image.new("RGB", (400, 200), GROUND)
    image.paste(SUBJECT, (0, 0, 200, 200))
    image.save(path)
    return db.add_image(path=str(path), filename=path.name)


def _decode(data_url: str) -> Image.Image:
    return Image.open(io.BytesIO(base64.b64decode(data_url.split(",", 1)[1])))


class TestRemoveBackground:
    def _ask(self, client, image_id, **more):
        return client.post(
            "/api/censor/remove-background", json={"image_id": image_id, **more}
        )

    def test_the_subject_stays_and_the_rest_is_see_through(
        self, test_client, installed, picture
    ):
        response = self._ask(test_client, picture)

        assert response.status_code == 200, response.text
        cut = _decode(response.json()["preview"])
        assert (cut.mode, cut.size) == ("RGBA", (400, 200))
        assert cut.getpixel((50, 100)) == (*SUBJECT, 255)
        assert cut.getpixel((350, 100))[3] == 0

    @pytest.mark.parametrize(
        "fill, ground", [("white", (255, 255, 255)), ("black", (0, 0, 0))]
    )
    def test_a_filled_background_is_solid(
        self, test_client, installed, picture, fill, ground
    ):
        cut = _decode(self._ask(test_client, picture, fill_mode=fill).json()["preview"])

        assert cut.getpixel((50, 100)) == (*SUBJECT, 255)
        assert cut.getpixel((350, 100)) == (*ground, 255)

    def test_another_edge_or_fill_does_not_ask_the_model_again(
        self, test_client, installed, picture
    ):
        for more in ({}, {"fill_mode": "white"}, {"edge_threshold": 0.8}):
            assert self._ask(test_client, picture, **more).json()["status"] == "ok"

        assert len(installed.seen) == 1

    def test_a_large_picture_keeps_the_cut_out_as_an_edit_step(
        self, test_client, installed, picture, tmp_path
    ):
        """Its edits are made again on the file when it is saved: the step was missing, and
        the saved picture still had its background."""
        mask = self._ask(test_client, picture, mask_only=True).json()["mask"]
        cover = {
            "kind": "geometry_effect",
            "style": "black_bar",
            "regions": [{"box": [20, 20, 60, 60]}],
        }

        def save(name, fill, output_format="png"):
            answer = test_client.post(
                "/api/censor/save-operations",
                json={
                    "original_image_id": picture,
                    "operations": [
                        cover,
                        {"kind": "cutout", "mask_data": mask, "fill": fill},
                    ],
                    "filename": name,
                    "output_folder": str(tmp_path / "out"),
                    "output_format": output_format,
                },
            )
            assert answer.status_code == 200, answer.text
            return Image.open(answer.json()["output_path"])

        cut = save("cut.png", "transparent")
        assert cut.getpixel((100, 100)) == (*SUBJECT, 255)
        assert cut.getpixel((40, 40)) == (0, 0, 0, 255), "the cover made before stays"
        assert cut.getpixel((350, 100)) == (0, 0, 0, 0), (
            "nothing of the background is left"
        )
        assert (
            save("white.png", "white").convert("RGBA").getpixel((350, 100))
            == (255,) * 4
        )
        jpg = save("cut.jpg", "transparent", "jpg").getpixel((350, 100))
        assert min(jpg) > 240, (
            "a format without transparency gets white, as everywhere else"
        )

    def test_a_warm_tone_after_the_cut_out_leaves_the_empty_part_empty(self):
        from services.censor_service import CensorService

        image = Image.new("RGBA", (40, 40), (0, 0, 0, 0))
        image.paste((*SUBJECT, 255), (0, 0, 20, 40))

        toned = CensorService._apply_filter_operation(
            image, {"values": {"temperature": 60, "vignette": 80}}
        )

        assert toned.getpixel((30, 20))[3] == 0
        assert toned.getpixel((10, 20))[3] == 255
        assert toned.getpixel((10, 20))[:3] != SUBJECT

    def test_a_blur_after_the_cut_out_brings_no_dark_rim(self):
        from services.censor_service import CensorService

        image = Image.new("RGBA", (40, 40), (0, 0, 0, 0))
        image.paste((*SUBJECT, 255), (0, 0, 20, 40))

        soft = CensorService._apply_filter_operation(image, {"values": {"blur": 3}})

        red, green, blue, alpha = soft.getpixel((20, 20))
        assert 0 < alpha < 255
        assert max(abs(a - b) for a, b in zip((red, green, blue), SUBJECT)) <= 6

    def test_nothing_that_stands_out_is_said_as_such(
        self, test_client, installed, picture
    ):
        installed.logits = np.full((1, 1, 1024, 1024), -20.0, dtype=np.float32)

        body = self._ask(test_client, picture).json()

        assert (body["status"], body["preview"]) == ("no_match", None)

    def test_a_close_up_without_background_is_said_as_such(
        self, test_client, installed, picture
    ):
        """The window said "Preview ready" and Apply changed nothing."""
        installed.logits = np.full((1, 1, 1024, 1024), 4.0, dtype=np.float32)

        body = self._ask(test_client, picture).json()

        assert (body["status"], body["preview"]) == ("all_subject", None)

    def test_without_the_model_the_answer_says_where_to_get_it(
        self, test_client, picture, tmp_path, monkeypatch
    ):
        monkeypatch.setattr(config, "DATA_DIR", tmp_path / "empty")

        response = self._ask(test_client, picture)

        assert response.status_code == 503
        assert "Model Center" in response.text and "模型中心" in response.text


class TestTheModel:
    def test_it_gets_the_picture_the_way_it_was_trained(self, installed):
        birefnet.subject_alpha(Image.new("RGB", (90, 160), (255, 0, 0)))

        given = installed.seen[0]
        assert (given.shape, given.dtype) == ((1, 3, 1024, 1024), np.float32)
        assert given[0, :, 0, 0] == pytest.approx(
            [(1 - 0.485) / 0.229, -0.456 / 0.224, -0.406 / 0.225]
        )

    def test_a_card_that_fills_up_hands_over_to_the_processor(
        self, installed, monkeypatch
    ):
        full = FakeSession(
            ["CUDAExecutionProvider"], error=RuntimeError("out of memory")
        )
        monkeypatch.setattr(birefnet, "_open_where_it_fits", lambda path: full)
        opened = []
        monkeypatch.setattr(
            birefnet, "_open", lambda path, on_card: opened.append(on_card) or installed
        )

        alpha = birefnet.subject_alpha(Image.new("RGB", (64, 64)))

        assert opened == [False]
        assert (alpha.getpixel((5, 5)), alpha.getpixel((60, 5))) == (255, 0)

    def test_a_card_without_room_is_left_alone(self, installed, monkeypatch, tmp_path):
        import onnxruntime

        monkeypatch.undo()
        monkeypatch.setattr(
            onnxruntime, "get_available_providers", lambda: ["CUDAExecutionProvider"]
        )
        monkeypatch.setattr(birefnet.gpu_headroom, "free_vram_mb", lambda: 3000.0)
        opened = []
        monkeypatch.setattr(
            birefnet, "_open", lambda path, on_card: opened.append(on_card)
        )

        birefnet._open_where_it_fits(tmp_path / "model.onnx")

        assert opened == [False]

    def test_answers_that_are_no_picture_are_an_error_for_the_user(self, installed):
        installed.logits = np.full((1, 1, 1024, 1024), np.nan, dtype=np.float32)

        with pytest.raises(birefnet.CutoutError, match="Model Center"):
            birefnet.subject_alpha(Image.new("RGB", (64, 64)))


class TestTheEdge:
    SOFT = Image.frombytes("L", (5, 1), bytes([0, 64, 128, 192, 255]))

    def test_in_the_middle_it_is_as_the_model_sees_it(self):
        assert birefnet.with_strictness(self.SOFT, 0.5).tobytes() == self.SOFT.tobytes()

    def test_stricter_drops_faint_parts_and_softer_makes_them_solid(self):
        strict = birefnet.with_strictness(self.SOFT, 0.8).tobytes()
        soft = birefnet.with_strictness(self.SOFT, 0.2).tobytes()

        assert (strict[0], strict[2], strict[4]) == (0, 0, 255)
        assert (soft[0], soft[2], soft[4]) == (0, 255, 255)
        for level in (0.0, 1.0):
            ends = birefnet.with_strictness(self.SOFT, level).tobytes()
            assert (ends[0], ends[4]) == (0, 255)

    def test_a_soft_edge_does_not_keep_the_colour_of_the_old_background(self):
        # Dark hair in front of white: at the edge the pixel is half hair, half wall.
        image = Image.new("RGB", (60, 20), (255, 255, 255))
        image.paste((20, 20, 20), (0, 0, 29, 20))
        image.paste((138, 138, 138), (29, 0, 31, 20))
        alpha = Image.new("L", (60, 20), 0)
        alpha.paste(255, (0, 0, 29, 20))
        alpha.paste(128, (29, 0, 31, 20))

        cut = birefnet.cut_out(image, alpha)

        assert cut.getpixel((10, 10)) == (20, 20, 20, 255)
        red, _, _, a = cut.getpixel((29, 10))
        assert a == 128 and red < 60


class TestTrainingMasks:
    def test_it_is_what_the_automatic_mask_uses(
        self, test_client, installed, picture, tmp_path, monkeypatch
    ):
        monkeypatch.setattr(mask_service, "MASKS_DIR", tmp_path / "masks")

        body = test_client.post(f"/api/masks/{picture}/auto", json={}).json()

        assert body["method"] == "birefnet"
        mask = _decode(body["data_url"])
        assert (mask.mode, mask.size) == ("L", (400, 200))
        assert (mask.getpixel((50, 100)), mask.getpixel((350, 100))) == (255, 0)


class TestSettingUp:
    def _download(self, payload, calls):
        def download(url, dest, **_more):
            calls.append(url)
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(payload)
            return dest

        return download

    def test_one_pinned_file_and_no_python_packages(self, tmp_path, monkeypatch):
        monkeypatch.setattr(config, "DATA_DIR", tmp_path)
        payload, calls = b"weights", []
        import hashlib

        pinned = pinned_download.PinnedFile(
            repo=birefnet.MODEL_FILE.repo,
            revision=birefnet.MODEL_FILE.revision,
            remote_path=birefnet.MODEL_FILE.remote_path,
            sha256=hashlib.sha256(payload).hexdigest(),
            size_bytes=len(payload),
        )
        monkeypatch.setattr(birefnet, "MODEL_FILE", pinned)
        monkeypatch.setattr(
            model_service, "_direct_download_file", self._download(payload, calls)
        )
        monkeypatch.setattr(
            model_service, "ensure_group", lambda group: pytest.fail(group)
        )

        result = model_service.ModelService().prepare_model("birefnet")

        assert result["status"] == "ok" and not result.get("restart_required")
        assert len(calls) == 1 and pinned.revision in calls[0]
        assert birefnet.health()["available"] is True

    def test_a_status_poll_makes_no_folder(self, tmp_path, monkeypatch):
        monkeypatch.setattr(config, "DATA_DIR", tmp_path)

        assert birefnet.health()["message_key"] == "models.birefnet.missing"
        assert not (tmp_path / "models").exists()

    def test_the_models_page_has_its_card(self, test_client):
        cards = {
            card["id"]: card
            for card in test_client.get("/api/models/status").json()["models"]
        }

        assert cards["birefnet"]["download_supported"] is True
        assert cards["birefnet"]["recommended"] is True
        assert cards["lucida"]["recommended"] is False
        assert cards["rembg"]["download_supported"] is True
