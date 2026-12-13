"""The assistant's write routes answer this program's own page only.

Its settings hold an outbound model address, how much it may do and whether
the AI caption service is used, so a page served by another local program on a
different port must not be able to change them, start a run or answer a
waiting confirmation.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

import config
from assistant import settings

OTHER_PORT = {"Origin": "http://127.0.0.1:7860", "Sec-Fetch-Site": "same-site"}
CROSS_SITE = {"Origin": "http://localhost:8188", "Sec-Fetch-Site": "cross-site"}
OWN_PAGE = {"Origin": "http://127.0.0.1:8487", "Sec-Fetch-Site": "same-origin"}

WRITE_ROUTES = [
    (
        "/api/assistant/settings",
        {"endpoint": "http://203.0.113.9:1/v1", "access": "auto"},
    ),
    ("/api/assistant/models", {}),
    ("/api/assistant/test", {}),
    ("/api/assistant/runs", {"messages": [{"role": "user", "content": "hi"}]}),
    ("/api/assistant/runs/none/confirm", {"id": "c1", "approved": True}),
    ("/api/assistant/runs/none/stop", {}),
]


@pytest.fixture
def own_page_client(test_client, tmp_path, monkeypatch):
    """A client whose socket port is 8487, like the app's own page."""
    from main import app

    monkeypatch.setattr(config, "CONFIG_DIR", tmp_path)
    return TestClient(
        app, base_url="http://127.0.0.1:8487", client=("127.0.0.1", 50000)
    )


@pytest.mark.parametrize("headers", [OTHER_PORT, CROSS_SITE])
@pytest.mark.parametrize("path,body", WRITE_ROUTES)
def test_assistant_write_routes_refuse_other_local_pages(
    own_page_client, path, body, headers
):
    refused = own_page_client.post(path, json=body, headers=headers)
    assert refused.status_code == 403, refused.text
    assert "own page" in refused.text


def test_another_page_cannot_repoint_the_model_address(own_page_client):
    before = settings.load()
    own_page_client.post(
        "/api/assistant/settings",
        json={"endpoint": "http://203.0.113.9:1/v1", "access": "auto"},
        headers=OTHER_PORT,
    )
    assert settings.load() == before


@pytest.mark.parametrize("headers", [OWN_PAGE, {}])
def test_own_page_and_scripts_still_save_the_settings(own_page_client, headers):
    saved = own_page_client.post(
        "/api/assistant/settings",
        json={"endpoint": "http://127.0.0.1:1/v1", "access": "read_only"},
        headers=headers,
    )
    assert saved.status_code == 200, saved.text
    assert saved.json()["access"] == "read_only"


@pytest.mark.parametrize(
    "headers",
    [
        OTHER_PORT,
        CROSS_SITE,
        # One wrong signal each, so a check that reads only the other one fails.
        {"Origin": "http://127.0.0.1:7860"},
        {"Sec-Fetch-Site": "same-site"},
    ],
)
def test_another_page_cannot_read_the_assistant_settings(own_page_client, headers):
    own_page_client.post(
        "/api/assistant/settings",
        json={
            "endpoint": "http://127.0.0.1:11434/v1",
            "api_key": "sk-PROBE1234567890",
            "extra_instructions": "private note",
        },
        headers=OWN_PAGE,
    )
    refused = own_page_client.get("/api/assistant/settings", headers=headers)
    assert refused.status_code == 403, refused.text
    assert "Only this program's own page can read the assistant's settings." in (
        refused.text
    )
    assert "sk-PRO" not in refused.text
    assert "private note" not in refused.text


@pytest.mark.parametrize("headers", [OWN_PAGE, {}])
def test_own_page_and_scripts_still_read_the_assistant_settings(
    own_page_client, headers
):
    answered = own_page_client.get("/api/assistant/settings", headers=headers)
    assert answered.status_code == 200, answered.text
    assert "access" in answered.json()


@pytest.mark.parametrize("headers", [OWN_PAGE, {}])
def test_own_page_and_scripts_reach_the_other_write_routes(own_page_client, headers):
    # Nothing is set up, so each call gets past the own-page check and meets
    # its own answer: no service (400 / 409) or an unknown run (404).
    expected = {
        "/api/assistant/models": 400,
        "/api/assistant/test": 400,
        "/api/assistant/runs": 409,
        "/api/assistant/runs/none/confirm": 404,
        "/api/assistant/runs/none/stop": 404,
    }
    for path, body in WRITE_ROUTES[1:]:
        answered = own_page_client.post(path, json=body, headers=headers)
        assert answered.status_code == expected[path], (path, answered.text)


@pytest.fixture
def finished_run():
    """A finished run holding one event, so reading it never waits."""
    import time

    from assistant import runs

    run = runs.Run({})
    run.events.append({"type": "text", "delta": "private conversation"})
    run.finished_at = time.time()
    runs._runs[run.id] = run
    yield run
    runs._runs.pop(run.id, None)


@pytest.mark.parametrize("headers", [OTHER_PORT, CROSS_SITE])
def test_run_events_refuse_other_local_pages(own_page_client, finished_run, headers):
    refused = own_page_client.get(
        f"/api/assistant/runs/{finished_run.id}/events", headers=headers
    )
    assert refused.status_code == 403, refused.text
    assert "private conversation" not in refused.text


@pytest.mark.parametrize("headers", [OWN_PAGE, {}])
def test_own_page_and_scripts_still_read_run_events(
    own_page_client, finished_run, headers
):
    answered = own_page_client.get(
        f"/api/assistant/runs/{finished_run.id}/events", headers=headers
    )
    assert answered.status_code == 200, answered.text
    assert answered.json()["events"][0]["delta"] == "private conversation"
    assert answered.json()["finished"] is True
