"""Tagging job supervision: worker-process lifecycle and start_tagging.

Moved verbatim from services/tagging_service.py (decomposition 2026-07).
"""

import logging
import multiprocessing
import queue as queue_module
import time
from typing import Dict, Optional

from fastapi import BackgroundTasks, HTTPException

from config import TAGGER_MODELS
from library_context import get_current_library_id
from services.tagging.progress import _build_tag_progress_state
from services.tagging.request import TagRequest
from services.tagging.runtime_plan import TORIIGATE_LOAD_HEARTBEAT_SECONDS
from services.tagging.worker import _tagging_worker_main

# NOTE(decomposition): keep the historical logger channel so log routing
# and output stay byte-identical after the services/tagging split.
logger = logging.getLogger("services.tagging_service")


def _close_setup_progress_queue(progress_queue: object, run_id: int) -> None:
    """Close setup-time queue resources without replacing the setup failure."""
    for operation_name in ("close", "join_thread"):
        operation = getattr(progress_queue, operation_name, None)
        if not callable(operation):
            continue
        try:
            operation()
        except Exception as error:
            logger.warning(
                "Tagging worker setup progress-queue cleanup failed.",
                extra={
                    "run_id": run_id,
                    "cleanup_operation": operation_name,
                    "error_type": type(error).__name__,
                    "cleanup_error": str(error),
                },
            )


def _release_server_gpu_models(run_id: int) -> None:
    """Free this process's resident GPU taggers before the worker loads its own.

    The worker is a separate process, so the residency claim inside it cannot
    see a model Smart Tag or single-image tagging left on the card here (D46).
    Best effort: a failure is logged and the run still starts.
    """
    try:
        from ai_runtime_guard import release_gpu_residents

        released = release_gpu_residents()
    except Exception as error:  # noqa: BLE001
        logger.warning(
            "Could not release resident GPU models before the tagging worker.",
            extra={"run_id": run_id, "error_type": type(error).__name__},
            exc_info=True,
        )
        return
    if released:
        logger.info(
            "Released resident GPU models before the tagging worker.",
            extra={"run_id": run_id, "released": released},
        )


class JobsMixin:
    """Job-supervision slice of TaggingService (assembled in services.tagging.service)."""

    def _run_tagging_job(
        self,
        request: TagRequest,
        run_id: Optional[int] = None,
        library_id: Optional[str] = None,
    ) -> None:
        """Run a tagging job in an isolated worker process and mirror progress back to the API."""
        if run_id is None:
            with self._lock:
                if self._active_run_id <= 0:
                    self._active_run_id = 1
                run_id = self._active_run_id

        with self._lock:
            if run_id != self._active_run_id:
                if self._pending_run_id == run_id:
                    self._pending_run_id = None
                return

        library_id = library_id or get_current_library_id()
        with self._lock:
            self._run_library_id = library_id
        started_at = time.time()
        progress_queue = None
        setup_stage = "building the runtime plan"
        try:
            runtime_plan = self._build_runtime_plan(request)
            # A spawn child starts at the contextvar default ('main'). Hand it
            # the library this job was started in.
            runtime_plan["library_id"] = library_id
            runtime_plan["started_at"] = started_at
            setup_stage = "creating the multiprocessing context"
            ctx = multiprocessing.get_context("spawn")
            setup_stage = "creating the worker progress queue"
            progress_queue = ctx.Queue()
            setup_stage = "creating the worker cancellation event"
            cancel_event = ctx.Event()
            setup_stage = "constructing the worker process"
            worker_process = ctx.Process(
                target=_tagging_worker_main,
                args=(runtime_plan, progress_queue, cancel_event),
                daemon=True,
            )
        except Exception as error:
            error_detail = str(error).strip() or type(error).__name__
            current_state = self.get_progress()
            self._apply_worker_progress(
                _build_tag_progress_state(
                    "error",
                    current=current_state.get("processed", 0),
                    total=current_state.get("total", 0),
                    tagged=current_state.get("tagged", 0),
                    errors=current_state.get("errors", 0),
                    message=(
                        f"Tagging worker setup failed while {setup_stage}: {error_detail}. "
                        "The run did not start. Check available system resources and "
                        "the backend log, then start tagging again."
                    ),
                    message_key="setup_failed",
                    run_id=run_id,
                ),
                run_id=run_id,
            )
            self._cleanup_worker_handles(run_id=run_id)
            if progress_queue is not None:
                _close_setup_progress_queue(progress_queue, run_id)
            logger.error(
                "Tagging worker setup failed.",
                extra={
                    "run_id": run_id,
                    "setup_stage": setup_stage,
                    "error_type": type(error).__name__,
                    "setup_error": error_detail,
                },
                exc_info=(type(error), error, error.__traceback__),
            )
            return

        should_abort = False
        saw_terminal_state = False
        last_worker_message_at = time.monotonic()
        last_loading_heartbeat_at = last_worker_message_at
        model_name = str(runtime_plan.get("model_name") or "")
        runtime_backend = str(
            TAGGER_MODELS.get(model_name, {}).get("runtime_backend", "wd14")
        ).lower()
        if runtime_plan.get("effective_use_gpu"):
            _release_server_gpu_models(run_id)

        try:
            with self._lock:
                if run_id != self._active_run_id:
                    should_abort = True
                else:
                    self._progress = _build_tag_progress_state(
                        "running",
                        message="Preparing tagger...",
                        message_key="preparing",
                        run_id=run_id,
                        model=model_name,
                        runtime_backend_target=(
                            "gpu" if runtime_plan.get("effective_use_gpu") else "cpu"
                        ),
                    )
                    self._worker_process = worker_process
                    self._worker_cancel_event = cancel_event
                    self._cancel_requested = False
                    worker_process.start()
                    if self._pending_run_id == run_id:
                        self._pending_run_id = None

            if should_abort:
                return

            while True:
                if self._cancel_requested:
                    cancel_event.set()

                try:
                    payload = progress_queue.get(timeout=0.25)
                    self._apply_worker_progress(payload, run_id=run_id)
                    last_worker_message_at = time.monotonic()
                    if payload.get("status") in {"done", "error", "cancelled"}:
                        saw_terminal_state = True
                except queue_module.Empty:
                    pass

                now = time.monotonic()
                if (
                    worker_process.is_alive()
                    and runtime_backend == "toriigate"
                    and (now - last_worker_message_at)
                    >= TORIIGATE_LOAD_HEARTBEAT_SECONDS
                    and (now - last_loading_heartbeat_at)
                    >= TORIIGATE_LOAD_HEARTBEAT_SECONDS
                ):
                    current_state = self.get_progress()
                    if (
                        current_state.get("status") == "running"
                        and int(current_state.get("current", 0) or 0) == 0
                        and int(current_state.get("total", 0) or 0) == 0
                    ):
                        elapsed_seconds = int(max(1, now - last_worker_message_at))
                        self._apply_worker_progress(
                            _build_tag_progress_state(
                                "running",
                                current=0,
                                total=0,
                                tagged=current_state.get("tagged", 0),
                                errors=current_state.get("errors", 0),
                                message=(
                                    "ToriiGate is still loading. "
                                    f"Elapsed {elapsed_seconds}s. This stage can use a lot of RAM/VRAM before the first image starts."
                                ),
                                message_key="torii_loading",
                                message_args={"seconds": elapsed_seconds},
                                runtime_backend_target=current_state.get(
                                    "runtime_backend_target", ""
                                ),
                                runtime_backend_actual=current_state.get(
                                    "runtime_backend_actual", ""
                                ),
                                runtime_backend_reason=current_state.get(
                                    "runtime_backend_reason", ""
                                ),
                                memory_pressure_warning=current_state.get(
                                    "memory_pressure_warning", ""
                                ),
                                run_id=run_id,
                            ),
                            run_id=run_id,
                        )
                        last_loading_heartbeat_at = now

                if not worker_process.is_alive():
                    saw_terminal_state = (
                        self._drain_worker_queue(progress_queue, run_id=run_id)
                        or saw_terminal_state
                    )
                    break

                if saw_terminal_state:
                    worker_process.join(timeout=2.0)
                    saw_terminal_state = (
                        self._drain_worker_queue(progress_queue, run_id=run_id)
                        or saw_terminal_state
                    )
                    if not worker_process.is_alive():
                        break

            worker_process.join(timeout=1.0)

            if not saw_terminal_state:
                current_state = self.get_progress()
                if self._cancel_requested:
                    self._apply_worker_progress(
                        _build_tag_progress_state(
                            "cancelled",
                            current=current_state.get("processed", 0),
                            total=current_state.get("total", 0),
                            tagged=current_state.get("tagged", 0),
                            errors=current_state.get("errors", 0),
                            message="Tagging worker stopped during cancellation.",
                            message_key="cancelled_worker_stopped",
                            run_id=run_id,
                        ),
                        run_id=run_id,
                    )
                else:
                    self._apply_worker_progress(
                        _build_tag_progress_state(
                            "error",
                            current=current_state.get("processed", 0),
                            total=current_state.get("total", 0),
                            tagged=current_state.get("tagged", 0),
                            errors=current_state.get("errors", 0),
                            message="Tagger worker crashed unexpectedly. The app stayed alive, but this tagging run was stopped.",
                            message_key="worker_crashed",
                            run_id=run_id,
                        ),
                        run_id=run_id,
                    )
        except Exception as error:
            current_state = self.get_progress()
            self._apply_worker_progress(
                _build_tag_progress_state(
                    "error",
                    current=current_state.get("processed", 0),
                    total=current_state.get("total", 0),
                    tagged=current_state.get("tagged", 0),
                    errors=current_state.get("errors", 0),
                    message=f"Error monitoring tagging worker: {error}",
                    message_key="monitor_error",
                    message_args={"detail": str(error)},
                    run_id=run_id,
                ),
                run_id=run_id,
            )
        finally:
            self._cleanup_worker_handles(progress_queue, run_id=run_id)

    def start_tagging(
        self, request: TagRequest, background_tasks: BackgroundTasks
    ) -> Dict[str, str]:
        """Start tagging images with WD14 tagger."""
        self._validate_tag_request(request)

        if self._get_tagger is None:
            raise HTTPException(status_code=500, detail="Tagger not initialized")

        with self._lock:
            worker_alive = bool(
                self._worker_process and self._worker_process.is_alive()
            )
            if self._pending_run_id == self._active_run_id or worker_alive:
                raise HTTPException(
                    status_code=409, detail="Tagging already in progress"
                )
            if self._progress["status"] in {"running", "cancelling"}:
                logger.warning(
                    "Recovering from stale tagging state %r with no live worker; allowing a fresh start.",
                    self._progress["status"],
                )
                self._worker_process = None
                self._worker_cancel_event = None
                self._cancel_requested = False

            self._active_run_id += 1
            run_id = self._active_run_id
            self._pending_run_id = run_id
            self._progress = _build_tag_progress_state(
                "running",
                message="Preparing tagger...",
                message_key="preparing",
                run_id=run_id,
                model=self._resolve_model_name(request),
                runtime_backend_target="gpu" if request.use_gpu else "cpu",
            )
        try:
            background_tasks.add_task(
                self._run_tagging_job, request, run_id, get_current_library_id()
            )
        except Exception as error:
            error_detail = str(error).strip() or type(error).__name__
            with self._lock:
                if (
                    run_id == self._active_run_id
                    and self._pending_run_id == run_id
                ):
                    self._pending_run_id = None
                    self._progress = _build_tag_progress_state(
                        "error",
                        message=(
                            "Failed to schedule tagging background task: "
                            f"{error_detail}"
                        ),
                        message_key="schedule_failed",
                        message_args={"detail": error_detail},
                        run_id=run_id,
                    )
            logger.error(
                "Failed to schedule tagging background task.",
                extra={
                    "run_id": run_id,
                    "error_type": type(error).__name__,
                    "scheduling_error": error_detail,
                },
                exc_info=(type(error), error, error.__traceback__),
            )
            raise
        return {
            "status": "started",
            "message": "Tagging started in background",
            "message_key": "started",
        }
