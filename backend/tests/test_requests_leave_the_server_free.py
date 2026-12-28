"""No request may hold up all the others.

The server answers in one loop. A route written ``async def`` that reads the
database there stopped every other request: the list of library folders for 5 s
with 25,000 pictures, and every heart or star for as long as a scan was writing.
"""

from __future__ import annotations

import ast
import asyncio
import threading
import time
from pathlib import Path

import pytest

import db_core
from utils.in_order import in_order

BACKEND = Path(__file__).resolve().parent.parent
METHODS = {"get", "post", "put", "patch", "delete"}

# Routes that answer from memory or a small file of the program itself, or that
# only start or stop something. Everything else is a plain ``def`` (it runs in a
# thread), or ``@in_order`` when quick writes must keep their order.
IN_MEMORY = {
    "main.py": {"support_open_log", "root"},
    "routers/assistant.py": {
        "get_settings",
        "save_settings",
        "list_tools",
        "start_run",
        "confirm_change",
        "stop_run",
    },
    "routers/censor_media.py": {"job_progress", "reveal_output", "cancel_job"},
    "routers/disguise.py": {
        "get_result",
        "get_default_cover_info",
        "get_default_cover",
    },
    "routers/file_manager.py": {"open_path"},
    "routers/generator_recipe.py": {"get_comfyui_setting"},
    "routers/images_parts/jobs.py": {
        "start_delete_selected_images_job",
        "start_remove_selected_images_job",
        "list_bulk_jobs",
        "get_bulk_job",
    },
    "routers/images_parts/repair.py": {"start_reconnect_missing_files"},
    "routers/images_parts/serving.py": {"open_folder"},
    "routers/models.py": {"get_mirror", "set_mirror", "prepare_model"},
    "routers/sorting.py": {
        "get_ai_jobs_endpoint",
        "start_scan",
        "acknowledge_scan_terminal",
        "rescan_library_root",
        "auto_refresh_library",
        "get_current_sort_image",
        "set_sort_folders",
        "get_sort_folders",
        "clear_sort_session",
    },
    "routers/tags.py": {
        "start_export_tags_batch_job",
        "download_combined_export",
        "export_presets",
    },
    "routers/tags_bulk.py": {"get_state"},
    "routers/vlm.py": {
        "get_providers",
        "detect_provider_endpoint",
        "get_presets",
        "get_settings",
        "save_settings",
        "batch_debug_chat",
    },
    "routers/vlm_presets.py": {
        "create_prompt_preset",
        "update_prompt_preset",
        "delete_prompt_preset",
    },
}
ABOUT_A_JOB = ("progress", "cancel", "pause", "resume", "reset")


def _routes_that_never_wait() -> dict[str, set[str]]:
    found: dict[str, set[str]] = {}
    for path in [BACKEND / "main.py", *sorted((BACKEND / "routers").rglob("*.py"))]:
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if not isinstance(node, ast.AsyncFunctionDef):
                continue
            calls = (
                one.func for one in node.decorator_list if isinstance(one, ast.Call)
            )
            if not any(getattr(call, "attr", "") in METHODS for call in calls):
                continue
            if any(
                isinstance(one, (ast.Await, ast.AsyncFor, ast.AsyncWith))
                for one in ast.walk(node)
            ):
                continue
            if not any(word in node.name for word in ABOUT_A_JOB):
                found.setdefault(path.relative_to(BACKEND).as_posix(), set()).add(
                    node.name
                )
    return found


def test_a_route_that_reads_something_runs_in_a_thread() -> None:
    known = {name: routes for name, routes in IN_MEMORY.items()}
    new = {
        name: routes - known.get(name, set())
        for name, routes in _routes_that_never_wait().items()
    }
    new = {name: sorted(routes) for name, routes in new.items() if routes}
    assert not new, f"write these as plain def (or @in_order for quick writes): {new}"


@pytest.mark.parametrize(
    ("method", "url", "body"),
    [
        ("GET", "/api/library-roots", None),
        ("GET", "/api/folders", None),
        ("GET", "/api/colors/missing-count", None),
        ("GET", "/api/collections", None),
        ("GET", "/api/collections/favorites/ids", None),
        ("GET", "/api/similarity/stats", None),
        ("GET", "/api/prompts/categories", None),
        ("GET", "/api/prompts/presets", None),
        ("GET", "/api/tags/bulk/ops", None),
        ("GET", "/api/images/{id}", None),
        ("GET", "/api/image-file/{id}", None),
        ("GET", "/api/image-thumbnail/{id}", None),
        ("GET", "/api/images/{id}/generator-recipe", None),
        ("POST", "/api/collections/favorites", {"image_id": "{id}", "favorited": True}),
        ("POST", "/api/images/{id}/rating", {"stars": 4}),
        ("PATCH", "/api/images/{id}/caption", {"ai_caption": "a cat"}),
        ("POST", "/api/collections", {"name": "New"}),
    ],
)
def test_the_database_is_not_opened_in_the_loop(
    test_client, test_db, tmp_path, method, url, body
) -> None:
    from PIL import Image

    path = tmp_path / "a.png"
    Image.new("RGB", (64, 64), "teal").save(path)
    image_id = test_db.add_image(
        path=str(path), filename="a.png", prompt="a cat", metadata_json="{}"
    )
    if body and body.get("image_id"):
        body = {**body, "image_id": image_id}
    in_loop: list[str] = []
    connect = db_core._connection_provider

    def watched():
        try:
            asyncio.get_running_loop()
            in_loop.append(threading.current_thread().name)
        except RuntimeError:
            pass
        return connect()

    db_core.set_connection_provider(watched)
    try:
        answer = test_client.request(
            method, url.replace("{id}", str(image_id)), json=body
        )
    finally:
        db_core.set_connection_provider(connect)

    assert answer.status_code == 200, answer.text
    assert not in_loop


def test_quick_writes_keep_their_order_and_leave_the_loop_free() -> None:
    done: list[int] = []

    @in_order
    def write(number: int, seconds: float) -> int:
        time.sleep(seconds)
        done.append(number)
        return number

    async def both() -> tuple[list[int], int]:
        turns = 0
        writes = asyncio.gather(write(1, 0.2), write(2, 0.0), write(3, 0.0))
        while not writes.done():
            turns += 1
            await asyncio.sleep(0.01)
        return await writes, turns

    answers, turns = asyncio.run(both())
    assert answers == [1, 2, 3] and done == [1, 2, 3]
    assert turns > 5
