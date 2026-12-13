"""The AI caption service's settings and outbound routes answer this program's own page only.

The assistant reads the caption service's proxy fields (and, when the user
chose "use the caption service", its address and key), so a page served by
another local program on a different port must not be able to change them, and
must not be able to make this program call out with the saved key.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

import config
from assistant import settings as assistant_settings
from routers import vlm

OTHER_PORT = {"Origin": "http://127.0.0.1:7860", "Sec-Fetch-Site": "same-site"}
CROSS_SITE = {"Origin": "http://localhost:8188", "Sec-Fetch-Site": "cross-site"}
# One wrong signal each, so a check that reads only the other one fails here.
PORT_ONLY = {"Origin": "http://127.0.0.1:7860"}
SITE_ONLY = {"Sec-Fetch-Site": "same-site"}
OWN_PAGE = {"Origin": "http://127.0.0.1:8487", "Sec-Fetch-Site": "same-origin"}
OTHER_PAGES = [OTHER_PORT, CROSS_SITE, PORT_ONLY, SITE_ONLY]

PLANTED_PROXY = "http://203.0.113.9:8080"

GUARDED_ROUTES = [
    (
        "/api/vlm/settings",
        {"http_proxy": PLANTED_PROXY},
        "change the AI caption settings",
    ),
    ("/api/vlm/test", {}, "test the AI caption service"),
    ("/api/vlm/probe-concurrency", {}, "test the AI caption service"),
    ("/api/vlm/models", {}, "list the AI caption service's models"),
    ("/api/vlm/caption", {"image_id": 999999999}, "start AI captioning"),
    ("/api/vlm/caption-batch", {"image_ids": [999999999]}, "start AI captioning"),
]


@pytest.fixture
def own_page_client(test_client, tmp_path, monkeypatch):
    """A client whose socket port is 8487, with settings files in a temp folder."""
    from main import app

    monkeypatch.setattr(config, "CONFIG_DIR", tmp_path)
    monkeypatch.setattr(vlm, "CONFIG_DIR", tmp_path)
    monkeypatch.setattr(vlm, "VLM_SETTINGS_PATH", tmp_path / "vlm-settings.json")
    return TestClient(
        app, base_url="http://127.0.0.1:8487", client=("127.0.0.1", 50000)
    )


@pytest.mark.parametrize("headers", OTHER_PAGES)
@pytest.mark.parametrize("path,body,what", GUARDED_ROUTES)
def test_caption_routes_refuse_other_local_pages(
    own_page_client, path, body, what, headers
):
    refused = own_page_client.post(path, json=body, headers=headers)
    assert refused.status_code == 403, refused.text
    assert f"Only this program's own page can {what}." in refused.text


@pytest.mark.parametrize("headers", OTHER_PAGES)
def test_another_page_cannot_plant_a_proxy_for_the_assistant(own_page_client, headers):
    own_page_client.post(
        "/api/assistant/settings",
        json={"endpoint": "http://127.0.0.1:11434/v1", "model": "local"},
        headers=OWN_PAGE,
    )
    own_page_client.post(
        "/api/vlm/settings", json={"http_proxy": PLANTED_PROXY}, headers=headers
    )
    connection = assistant_settings.resolve()
    assert connection is not None
    assert connection.http_proxy == ""
    assert vlm._load_vlm_settings().get("http_proxy", "") == ""


@pytest.mark.parametrize("headers", [OWN_PAGE, {}])
def test_own_page_and_scripts_still_save_the_caption_settings(own_page_client, headers):
    saved = own_page_client.post(
        "/api/vlm/settings",
        json={"http_proxy": "http://127.0.0.1:7890"},
        headers=headers,
    )
    assert saved.status_code == 200, saved.text
    assert vlm._load_vlm_settings()["http_proxy"] == "http://127.0.0.1:7890"


@pytest.mark.parametrize("headers", [OWN_PAGE, {}])
def test_own_page_and_scripts_reach_the_outbound_routes(own_page_client, headers):
    # Nothing is set up, so each call gets past the own-page check and meets
    # its own answer: no service configured.
    for path in ("/api/vlm/test", "/api/vlm/models"):
        answered = own_page_client.post(path, json={}, headers=headers)
        assert answered.status_code == 400, (path, answered.text)
        assert "No endpoint configured" in answered.text
