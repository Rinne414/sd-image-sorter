"""What is running right now, so a restart can ask before stopping it.

Best effort by design: every source is read on its own and one that cannot be
read is skipped. The answer only decides whether the user is asked "restart
anyway?"; it never blocks the restart.
"""

from __future__ import annotations

import logging
import time
from typing import Any, Callable, Dict, List

from fastapi import HTTPException

_log = logging.getLogger(__name__)

_MOVE_ACTIVE_STATUSES = {"running", "cancelling"}

# Internal job names mapped to the few plain ids the page words for people.
_PLAIN_IDS = {
    "scan": "scan",
    "gallery_tag": "tagging",
    "smart_tag": "tagging",
    "ai_queue": "tagging",
    "ai_dispatch": "tagging",
    "vlm_caption": "captions",
    "aesthetic": "aesthetic",
    "style_index": "style_index",
}
# AI runtime work that one of these already names is not listed twice.
_AI_WORK_IDS = {"tagging", "captions", "aesthetic", "style_index"}


def _gallery_jobs() -> List[str]:
    """Scan, AI tagging, Gallery route jobs, aesthetic scoring and the style index.

    Reuses the Clear Gallery check, which reports running jobs through its 409.
    """
    from routers.sorting import (
        _get_aesthetic_service_for_clear,
        _get_tagging_service_for_clear,
        _require_clear_gallery_jobs_idle,
        get_sorting_service,
        get_tagging_pipeline_service,
    )

    try:
        _require_clear_gallery_jobs_idle(
            get_sorting_service(),
            _get_tagging_service_for_clear(),
            get_tagging_pipeline_service(),
            _get_aesthetic_service_for_clear(),
        )
    except HTTPException as exc:
        detail = exc.detail if isinstance(exc.detail, dict) else {}
        return [
            _PLAIN_IDS.get(str(job), "background_jobs")
            for job in detail.get("jobs") or []
        ]
    return []


def _file_moves() -> List[str]:
    from routers.sorting import get_sorting_service

    service = get_sorting_service()
    moving = (
        service.get_move_progress().get("status") in _MOVE_ACTIVE_STATUSES
        or service.get_batch_move_progress().get("status") in _MOVE_ACTIVE_STATUSES
    )
    return ["file_moves"] if moving else []


def _ai_runtime_jobs() -> List[str]:
    from ai_runtime_guard import get_ai_jobs_snapshot

    # Looking at the pictures for the search is the program's own idea: it stands back
    # for these jobs itself (services.sight_index) and goes on after a restart.
    labels = [str(job["label"]) for job in get_ai_jobs_snapshot().get("jobs") or []]
    return ["ai"] if any("siglip2" not in label for label in labels) else []


def _bulk_jobs() -> List[str]:
    from services.bulk_job_service import get_bulk_job_service

    return (
        ["background_jobs"]
        if get_bulk_job_service().list_jobs(active_only=True)
        else []
    )


def _model_setup() -> List[str]:
    # Read through the module: routers.models rebinds _prepare_result.
    import routers.models as models_router
    from services.model_service import get_download_progress

    with models_router._prepare_lock:
        preparing = bool(models_router._prepare_result.get("active"))
    if preparing or get_download_progress().get("active"):
        return ["model_setup"]
    return []


_SOURCES: tuple[Callable[[], List[str]], ...] = (
    _gallery_jobs,
    _file_moves,
    _ai_runtime_jobs,
    _bulk_jobs,
    _model_setup,
)


def _sight_progress() -> Dict[str, Any]:
    from services.sight_index import get_sight_index

    return get_sight_index().get_progress()


def _similarity_progress() -> Dict[str, Any]:
    import database as db
    from similarity import get_similarity_index

    return get_similarity_index(db).get_progress()


# Runs over many pictures that take the AI for one batch at a time, by how their job's name begins.
_LONG_RUNS: Dict[str, Callable[[], Dict[str, Any]]] = {
    "siglip2": _sight_progress,
    "clip-similarity": _similarity_progress,
}


# What a run of AI descriptions (Smart Tag) takes the AI for, one picture at a time.
_DESCRIPTION_WORK = ("toriigate", "florence2", "tagger-load:", "wd14-tagger", "cl-tagger", "oppai-oracle")


def _with_descriptions(jobs: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """The run of AI descriptions as one job, also between two pictures and when a cloud service writes them."""
    from services.smart_tag.pipeline import get_active_job

    run = get_active_job()
    if run is None:
        return jobs
    told: Dict[str, Any] = {"run": "smart-tag"}
    if run.total:
        told.update(done=run.processed, total=run.total)
    at = next((i for i, job in enumerate(jobs) if str(job["label"]).startswith(_DESCRIPTION_WORK)), None)
    if at is not None:
        return [*jobs[:at], {**jobs[at], **told}, *jobs[at + 1 :]]
    own = {
        "label": "smart-tag-tags" if run.stage in ("tagging", "consensus") else "smart-tag",
        "tier": "none",
        "elapsed_seconds": round(max(0.0, time.time() - run.started_at), 1),
        "stuck": False,
    }
    return [*jobs, {**own, **told}]


def with_progress(snapshot: Dict[str, Any]) -> Dict[str, Any]:
    """The snapshot of the AI's jobs; one that belongs to a long run also says ``done`` and ``total``."""

    def told(job: Dict[str, Any]) -> Dict[str, Any]:
        for start, read in _LONG_RUNS.items():
            if str(job["label"]).startswith(start):
                progress = read()
                if progress["running"] and progress["total"]:
                    return {**job, "done": progress["processed"], "total": progress["total"]}
        return job

    return {**snapshot, "jobs": _with_descriptions([told(job) for job in snapshot["jobs"]])}


def collect_busy_jobs() -> List[str]:
    """Plain ids of the jobs running now, without duplicates, in a stable order.

    Ids: scan, tagging, captions, aesthetic, style_index, file_moves,
    background_jobs, model_setup, ai.
    """
    jobs: List[str] = []
    for source in _SOURCES:
        try:
            jobs.extend(source())
        except Exception as exc:  # noqa: BLE001 - one unreadable source must not hide the rest
            _log.debug("Busy-job source %s could not be read: %s", source.__name__, exc)
    unique = list(dict.fromkeys(jobs))
    if "ai" in unique and _AI_WORK_IDS.intersection(unique):
        unique.remove("ai")
    return unique
