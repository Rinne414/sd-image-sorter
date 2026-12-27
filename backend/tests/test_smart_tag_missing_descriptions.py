"""A Smart Tag run says how many pictures got no description, and why."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import pytest

from routers import vlm as vlm_router
from services import smart_tag_service
from services.smart_tag import caption_phase, tagging
from services.smart_tag.jobs import SmartTagJobState
from services.smart_tag.pipeline_stages import _finish_job
from services.smart_tag.request import SmartTagRequest, vlm_captioner_problem
from services.smart_tag.results import _booru_partial_from_tag_result
from vlm_providers.base import VLMConfig, VLMResult
from vlm_providers.refusals import did_not_describe

REFUSED = VLMResult(caption="I can't describe this image.", error="The model did not describe it", error_type="nsfw_refused")


class Describer:
    """Answers with the given results, one per picture."""

    def __init__(self, *answers: VLMResult):
        self.answers = list(answers)
        self.config = VLMConfig(concurrent_requests=1)

    async def caption_image(self, _path: str, *, tags: Any = None) -> VLMResult:
        return self.answers.pop(0)


@pytest.fixture
def stored(monkeypatch) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    monkeypatch.setattr(caption_phase, "_persist_result", lambda image_id, result, *_a, **_k: rows.append(result))
    return rows


def _run(describer: Describer, *, with_tags: bool) -> SmartTagJobState:
    count = len(describer.answers)
    request = SmartTagRequest(
        image_ids=list(range(1, count + 1)), enable_wd14=with_tags, enable_vlm=True, natural_language_mode="vlm"
    )
    job = SmartTagJobState(job_id="job", status="running", total=count)
    context = caption_phase._build_caption_phase(request, describer, None)
    items = [
        (str(image_id), image_id, f"{image_id}.png", _booru_partial_from_tag_result({}, request))
        for image_id in request.image_ids
    ]
    caption_phase._run_caption_phase(job, request, items, context)
    _finish_job(job, request)
    return job


def test_a_refusal_is_not_stored_and_the_run_says_so(stored):
    job = _run(Describer(REFUSED, VLMResult(caption="A girl.")), with_tags=True)

    assert [row["nl_text"] for row in stored] == ["", "A girl."]
    assert (job.status, job.succeeded, job.failed) == ("warning", 2, 0)
    assert "1 image got no description" in job.message and REFUSED.error in job.message
    assert job.message_args["undescribed"] == 1 and job.message_args["undescribed_reason"] == REFUSED.error


def test_the_log_file_does_not_hold_what_the_model_said_about_a_picture(stored, caplog):
    error = did_not_describe("I can't describe this photo of a bedroom.")

    job = _run(Describer(VLMResult(error=error, error_type="nsfw_refused")), with_tags=True)

    assert "bedroom" in job.message_args["undescribed_reason"]
    assert "Description failed for image 1" in caplog.text and "bedroom" not in caplog.text


def test_without_a_tagger_a_picture_without_description_has_failed(stored):
    job = _run(Describer(REFUSED, VLMResult(caption="A girl.")), with_tags=False)

    assert [row["nl_text"] for row in stored] == ["A girl."]
    assert (job.status, job.succeeded, job.failed) == ("warning", 1, 1)
    assert job.errors == [{"image_id": "1", "error": REFUSED.error}]


def test_the_run_says_how_many_descriptions_were_shortened(stored):
    job = _run(Describer(VLMResult(caption="A girl.", truncated=True), VLMResult(caption="A boy.")), with_tags=True)

    assert (job.status, job.message_args["shortened"]) == ("warning", 1)
    assert "1 description reached the token limit" in job.message


def _run_toriigate(answer: dict[str, Any]) -> SmartTagJobState:
    request = SmartTagRequest(image_ids=[1], enable_wd14=True, enable_vlm=True, natural_language_mode="toriigate")
    job = SmartTagJobState(job_id="job", status="running", total=1)
    local = SimpleNamespace(tag=lambda _path, **_kwargs: answer)
    context = caption_phase._build_caption_phase(request, None, local)
    caption_phase._run_caption_phase(
        job, request, [("1", 1, "1.png", _booru_partial_from_tag_result({}, request))], context
    )
    _finish_job(job, request)
    return job


def test_a_local_describer_that_fails_is_reported_with_its_reason(stored):
    job = _run_toriigate({"general_tags": [], "error": "CUDA out of memory"})

    assert (job.status, job.message_args["undescribed"]) == ("warning", 1)
    assert "CUDA out of memory" in job.message_args["undescribed_reason"]


def test_a_local_description_that_was_cut_off_is_counted(stored):
    job = _run_toriigate({"nl_text": "A girl.", "general_tags": [], "truncated": True})

    assert [row["nl_text"] for row in stored] == ["A girl."]
    assert (job.status, job.message_args["shortened"]) == ("warning", 1)


def test_a_local_description_without_one_whole_sentence_says_what_helps(stored):
    job = _run_toriigate({"nl_text": "", "general_tags": [], "truncated": True})

    assert "token limit" in job.message_args["undescribed_reason"]


def test_a_description_that_was_stopped_is_neither_saved_nor_counted(stored):
    job = _run_toriigate({"nl_text": "", "general_tags": [], "stopped": True})

    assert stored == []
    assert (job.processed, job.undescribed, job.failed) == (0, 0, 0)


def test_the_local_describer_hears_that_the_run_was_cancelled(monkeypatch):
    describer = SimpleNamespace(load=lambda: None)
    monkeypatch.setattr("toriigate_tagger.get_toriigate_tagger", lambda **_settings: describer)
    monkeypatch.setattr("model_health.get_torch_onnx_runtime_health", lambda: {"torch_cuda_available": True})
    job = SmartTagJobState(job_id="job")
    tagging._load_toriigate_for_phase2(job, SmartTagRequest(image_ids=[1], natural_language_mode="toriigate"))

    assert describer.should_stop() is False
    job.cancel_requested = True
    assert describer.should_stop() is True


def test_a_describer_that_could_not_start_is_reported(monkeypatch):
    monkeypatch.setattr(smart_tag_service, "_resolve_tagger", lambda _request: SimpleNamespace())
    monkeypatch.setattr(vlm_router, "_build_config", lambda: VLMConfig(provider="openai_compat", endpoint=""))
    monkeypatch.setattr(smart_tag_service, "_run_windowed_pipeline", _tags_only)
    job = SmartTagJobState(job_id="job")

    smart_tag_service._run_pipeline(
        job, SmartTagRequest(image_ids=[1], enable_wd14=True, enable_vlm=True, natural_language_mode="vlm")
    )

    assert job.status == "warning"
    assert "endpoint" in job.message and "No descriptions were written" in job.message


def _tags_only(job, request, **_kwargs):
    job.succeeded = job.processed = job.total
    _finish_job(job, request)


@pytest.mark.parametrize("settings,ready", [
    ({"provider": "anthropic", "api_key": "k"}, True),
    ({"provider": "gemini", "api_key": "k"}, True),
    ({"provider": "gemini", "use_vertex": True, "vertex_project": "p"}, True),
    ({"provider": "anthropic"}, False),
    ({"provider": "openai_compat", "api_key": "k"}, False),
])
def test_claude_and_gemini_need_no_address(monkeypatch, settings, ready):
    monkeypatch.setattr(vlm_router, "_build_config", lambda: VLMConfig(**settings))

    assert (vlm_captioner_problem() is None) is ready


def test_a_company_project_at_google_is_not_mistaken_for_missing_settings(monkeypatch):
    """Vertex has neither an address nor a key: the run used to go on without descriptions."""
    started: list[Any] = []
    monkeypatch.setattr(smart_tag_service, "_resolve_tagger", lambda _request: SimpleNamespace())
    monkeypatch.setattr(
        vlm_router, "_build_config", lambda: VLMConfig(provider="gemini", use_vertex=True, vertex_project="p")
    )
    monkeypatch.setattr(
        smart_tag_service, "_run_windowed_pipeline", lambda *_a, vlm_provider=None, **_k: started.append(vlm_provider)
    )

    smart_tag_service._run_pipeline(
        SmartTagJobState(job_id="job"),
        SmartTagRequest(image_ids=[1], enable_wd14=True, enable_vlm=True, natural_language_mode="vlm"),
    )

    assert getattr(started[0], "name", None) == "gemini"
