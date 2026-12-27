"""GET /api/system/ai-jobs: a job of a run over many pictures says how far the run is."""

import ai_runtime_guard
import pytest
from services import busy_jobs


def _snapshot(*labels):
    return {"active": len(labels), "jobs": [{"label": label, "tier": "vram"} for label in labels]}


@pytest.mark.parametrize(
    "run, told",
    [
        ({"running": True, "processed": 330, "total": 1290}, {"done": 330, "total": 1290}),
        ({"running": True, "processed": 0, "total": 0}, {}),
        ({"running": False, "processed": 1290, "total": 1290}, {}),
    ],
)
def test_only_a_run_with_pictures_left_has_numbers(test_client, monkeypatch, run, told):
    monkeypatch.setitem(busy_jobs._LONG_RUNS, "siglip2", lambda: run)
    monkeypatch.setattr(
        ai_runtime_guard, "get_ai_jobs_snapshot", lambda: _snapshot("siglip2", "wd14-tagger")
    )

    jobs = test_client.get("/api/system/ai-jobs").json()["jobs"]

    assert jobs == [{"label": "siglip2", "tier": "vram", **told}, {"label": "wd14-tagger", "tier": "vram"}]


@pytest.mark.parametrize(
    "labels, stage, shown",
    [
        (["toriigate-inference"], "vlm", "toriigate-inference"),
        (["wd14-tagger"], "tagging", "wd14-tagger"),
        # Between two pictures, and with a cloud service, nothing holds the AI.
        ([], "vlm", "smart-tag"),
        ([], "tagging", "smart-tag-tags"),
    ],
)
def test_a_run_of_descriptions_is_one_job_with_its_numbers(test_client, monkeypatch, labels, stage, shown):
    from services.smart_tag import pipeline
    from services.smart_tag.jobs import SmartTagJobState

    run = SmartTagJobState(job_id="one", status="running", stage=stage, total=6, processed=2)
    monkeypatch.setattr(pipeline, "get_active_job", lambda: run)
    monkeypatch.setattr(ai_runtime_guard, "get_ai_jobs_snapshot", lambda: _snapshot(*labels))

    (job,) = test_client.get("/api/system/ai-jobs").json()["jobs"]

    assert (job["label"], job["run"], job["done"], job["total"]) == (shown, "smart-tag", 2, 6)


@pytest.mark.parametrize("name", sorted(busy_jobs._LONG_RUNS))
def test_the_runs_themselves_can_be_asked(test_client, name):
    progress = busy_jobs._LONG_RUNS[name]()

    assert {"running", "processed", "total"} <= progress.keys()
