"""Connections that are cut in the moment they are made do not end the listening (Windows' proactor loop did)."""

import socket
import struct
import sys
import threading
import time
import urllib.request

import pytest
import uvicorn

import main

CUTS = 400
STARTS_WITHIN_SECONDS = 10
# On, with no time to linger: two shorts on Windows, two ints elsewhere.
CLOSE_WITH_A_RESET = struct.pack("hh" if sys.platform == "win32" else "ii", 1, 0)


async def tiny_program(scope, _receive, send):
    if scope["type"] != "http":
        return
    await send({"type": "http.response.start", "status": 200, "headers": [(b"content-length", b"2")]})
    await send({"type": "http.response.body", "body": b"ok"})


@pytest.fixture
def port():
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        free = probe.getsockname()[1]
    server = uvicorn.Server(main.build_server_config(tiny_program, "127.0.0.1", free))
    runs = threading.Thread(target=server.run, daemon=True)
    runs.start()
    ends = time.monotonic() + STARTS_WITHIN_SECONDS
    while not server.started and time.monotonic() < ends:
        time.sleep(0.02)
    assert server.started
    yield free
    server.should_exit = True
    runs.join(STARTS_WITHIN_SECONDS)


def cut_a_connection(port: int) -> None:
    caller = socket.socket()
    caller.setblocking(False)
    # Closed with a reset, as a browser that is ended does it.
    caller.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, CLOSE_WITH_A_RESET)
    caller.connect_ex(("127.0.0.1", port))
    caller.close()


def test_the_program_still_answers_after_connections_that_were_cut_at_once(port):
    for _ in range(CUTS):
        cut_a_connection(port)
    time.sleep(0.3)

    with urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=10) as answer:
        assert answer.read() == b"ok"
