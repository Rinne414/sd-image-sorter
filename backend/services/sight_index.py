"""Shows every picture to SigLIP 2 once, so a search can look at them.

It starts by itself, after the model was downloaded and whenever a search meets
pictures without a vector, and it is the least important thing the program does:
it stands back while anything the user started is running, and can be paused.
Nothing starts without the model, nor when the program starts.

The job itself is the style vectors' own (batches, rows, the check that a
picture is still the one the scan knows); this says what is different here.
"""

from __future__ import annotations

import contextvars
import logging
import threading
import time
from typing import Any, Callable, Dict, List, Optional, Set

import database as db
import siglip2
from ai_runtime_guard import PRIORITY_BATCH, AiRuntimeBusyError
from db_style_vectors import pictures_without_vector
from library_context import current_library_sql, get_current_library_id
from process_priority import lower_current_thread_priority
from services.busy_jobs import collect_busy_jobs
from services.service_provider import ServiceProvider
from services.style_vector_prepare import PreparedPicture, prepare_picture
from services.style_vector_service import StyleVectorService
from utils.source_paths import resolve_existing_indexed_image_path

logger = logging.getLogger(__name__)

IDLE = "idle"
RUNNING = "running"
STANDING_BACK = "waiting"
PAUSED = "paused"
STOPPED = "stopped"

# How often it asks whether the user's own work is done.
_ASK_AGAIN_SECONDS = 1.0
# A picture that did not open (a drive that is off, a broken file) is left alone this long.
_TRY_AGAIN_SECONDS = 600.0


class _OwnThread:
    """What the job expects of FastAPI's BackgroundTasks: here it outlives the search that started it."""

    @staticmethod
    def add_task(work: Callable[..., None], *args: Any) -> None:
        def run() -> None:
            lower_current_thread_priority()
            work(*args)

        # The thread works in the library the search was made in.
        context = contextvars.copy_context()
        threading.Thread(
            target=context.run, args=(run,), name="sight-index", daemon=True
        ).start()


class SightIndex(StyleVectorService):
    """The one job that looks at the pictures, and what it says about itself."""

    def __init__(
        self,
        encoder: Any = siglip2.picture_encoder,
        busy: Callable[[], List[str]] = collect_busy_jobs,
        tasks: Any = _OwnThread,
    ) -> None:
        super().__init__()
        self._encoder = encoder
        self._busy = busy
        self._tasks = tasks
        self._start_lock = threading.Lock()
        self._library: Optional[str] = None
        self._next: Optional[contextvars.Context] = None
        self._is_standing_back = False
        # The model itself failed: it would fail for every picture.
        self._is_broken = False
        # Picture that could not be opened -> when it was tried.
        self._unopened: Dict[int, float] = {}

    # ----------------------------------------------------------- from outside
    def start(self, *, again: bool = False) -> None:
        """Look at what is new in the open library. ``again``: also after the model failed."""
        if not siglip2.is_installed():
            return
        with self._start_lock:
            if self.is_running():
                self._come_here_first()
                return
            if self._is_broken and not again:
                return
            self._is_broken = False
            self._library = get_current_library_id()
            self.start_extraction(self._tasks, space=siglip2.SPACE, with_artist=False)

    def status(self) -> Dict[str, Any]:
        """Whether the model is there, how many pictures of the open library wait, and what the job does."""
        installed = siglip2.is_installed()
        return {
            "installed": installed,
            "download_mb": siglip2.download_megabytes(),
            "waiting": self._waiting() if installed else 0,
            "state": self.state(),
        }

    def state(self) -> str:
        progress = self.get_progress()
        if not progress["running"]:
            return STOPPED if self._is_broken else IDLE
        if progress["paused"]:
            return PAUSED
        return STANDING_BACK if self._is_standing_back else RUNNING

    def _waiting(self) -> int:
        progress = self.get_progress()
        if progress["running"] and self._library == get_current_library_id():
            return progress["total"] - progress["processed"]
        library_sql, library_params = current_library_sql("i.library_id")
        with db.get_db() as conn:
            return pictures_without_vector(
                conn.cursor(),
                space=siglip2.SPACE,
                model_version=siglip2.MODEL_VERSION,
                library_sql=library_sql,
                library_params=library_params,
                leave_out=self._left_alone(),
            )

    def _left_alone(self) -> Set[int]:
        since = time.monotonic() - _TRY_AGAIN_SECONDS
        return {image_id for image_id, at in self._unopened.items() if at > since}

    def _come_here_first(self) -> None:
        """A search in another library: its pictures come before the rest of the one at work."""
        if self._library == get_current_library_id() or self.get_progress()["paused"]:
            return
        self._next = contextvars.copy_context()
        self.request_cancel()

    # ------------------------------------------------- what the job asks for
    @staticmethod
    def _require_space(space: str) -> str:
        return siglip2.SPACE

    @staticmethod
    def _version_of(space: str, model_path: Optional[str]) -> str:
        return siglip2.MODEL_VERSION

    def _pending_rows(self, **query: Any) -> list:
        rows = super()._pending_rows(**query, pictures_only=True)
        left_alone = self._left_alone()
        return [row for row in rows if row[0] not in left_alone]

    @staticmethod
    def _prepare_row(row: Any, model_version: str, identifier: Any = None) -> Any:
        """As for the other vectors, except that a picture that is not there is only passed over.

        Nobody asked for this job: it must not mark the pictures of an unplugged drive.
        """
        image_id, path = row[:2]
        if resolve_existing_indexed_image_path(path, backend_file=__file__):
            return prepare_picture(row, model_version, identifier)
        gone = FileNotFoundError(f"Image file not found for image {image_id}")
        return PreparedPicture(image_id=image_id, indexed_path=path, error=gone)

    def _load_identifier(self, **_settings: Any) -> Any:
        """It opens with the first picture that does: a run over a drive that is off needs no model."""
        return self._encoder

    def _identify_batch(
        self, identifier: Any, batch: List[Any], *_artist_options: Any
    ) -> List[Any]:
        """One forward for the batch, tried again while another program keeps the model from running.

        Whatever else fails here is the model and not a picture: it ends the job.
        """
        items = [(item.image_path, item.payload) for item in batch]
        while True:
            try:
                return identifier.extract_style_vectors_and_identifications(
                    items, priority=PRIORITY_BATCH
                )
            except AiRuntimeBusyError:
                if self._is_cancelled():
                    raise
                time.sleep(_ASK_AGAIN_SECONDS)
            except Exception:
                self._is_broken = True
                raise

    def _extract_batch(
        self, identifier: Any, batch: List[Any], **options: Any
    ) -> List[Any]:
        outcomes = super()._extract_batch(identifier, batch, **options)
        for item, outcome in zip(batch, outcomes):
            if isinstance(outcome, Exception):
                self._unopened[item.image_id] = time.monotonic()
        return outcomes

    def _wait_while_paused(self) -> None:
        """Between two batches: for the user's pause, and until nothing they started is running."""
        try:
            while True:
                super()._wait_while_paused()
                if self._is_cancelled() or not self._busy():
                    return
                self._is_standing_back = True
                time.sleep(_ASK_AGAIN_SECONDS)
        finally:
            self._is_standing_back = False

    @staticmethod
    def _release_memory() -> None:
        """The other vectors' jobs tidy up after torch, which this one never loads."""

    def _run_extraction(self, *job: Any) -> None:
        try:
            super()._run_extraction(*job)
        finally:
            self._encoder.release()
        following, self._next = self._next, None
        if following is not None:
            following.run(self.start)


_provider = ServiceProvider(SightIndex)
get_sight_index = _provider.get
set_sight_index = _provider.set
