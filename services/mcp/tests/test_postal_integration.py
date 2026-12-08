"""Verify MCP dispatches lookups to FastAPI over HTTP."""

import asyncio
import importlib
import json
import socket
import threading
import time
from pathlib import Path

import httpx
import pytest
import uvicorn
from mcp.client.session import ClientSession
from mcp.client.streamable_http import streamable_http_client

import lookup_postal_codes
import server


def _start(app):
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    sock.listen()
    port = sock.getsockname()[1]
    instance = uvicorn.Server(uvicorn.Config(app, log_level="error"))
    thread = threading.Thread(target=instance.run, kwargs={"sockets": [sock]}, daemon=True)
    thread.start()
    deadline = time.monotonic() + 10
    while not instance.started and thread.is_alive() and time.monotonic() < deadline:
        time.sleep(0.01)
    if not instance.started:
        instance.should_exit = True
        thread.join(timeout=10)
        sock.close()
        raise RuntimeError("Test server failed to start.")
    return instance, thread, sock, port


def test_mobile_and_mcp_tool_use_fastapi(monkeypatch):
    pytest.importorskip("pandas")
    pytest.importorskip("joblib")
    pytest.importorskip("fastapi")
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[2] / "fastapi"))
    housing_api = importlib.import_module("app")
    monkeypatch.setenv("COURSE_KEY", "synthetic-test-key")
    monkeypatch.setattr(housing_api, "load_artifacts", lambda: (object(), {
        "00120": "00120  Punavuori - Bulevardi (Helsinki)",
        "00150": "00150  Punavuori - Eira (Helsinki)",
    }))
    running = []
    try:
        api = _start(housing_api.app)
        running.append(api)
        monkeypatch.setattr(lookup_postal_codes, "MODEL_URL", f"http://127.0.0.1:{api[3]}")
        mcp = _start(server.mcp.streamable_http_app())
        running.append(mcp)
        base = f"http://127.0.0.1:{mcp[3]}"
        mobile = f"{base}/mobile/postal-codes/lookup"
        assert httpx.post(mobile, json={"area": "Punavuori"}).status_code == 401
        result = httpx.post(mobile, json={"area": "punavuori"}, headers={"X-Course-Key": "synthetic-test-key"})
        assert result.status_code == 200
        assert [match["postal_code"] for match in result.json()["matches"]] == ["00120", "00150"]

        async def call_tool():
            async with streamable_http_client(f"{base}/mcp") as streams:
                async with ClientSession(*streams) as session:
                    await session.initialize()
                    return await session.call_tool("lookup_postal_codes", {"area": "punavuori"})

        mcp_result = asyncio.run(call_tool())
        assert not mcp_result.is_error
        assert json.loads(mcp_result.content[0].text) == result.json()
        housing_api.STATE["postal_map"] = {}
        failed = httpx.post(mobile, json={"area": "Punavuori"}, headers={"X-Course-Key": "synthetic-test-key"})
        assert failed.status_code == 502
    finally:
        for instance, _, _, _ in reversed(running):
            instance.should_exit = True
        for _, thread, sock, _ in reversed(running):
            thread.join(timeout=10)
            sock.close()
            assert not thread.is_alive()
