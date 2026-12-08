import json
from types import SimpleNamespace

import pytest
from starlette.testclient import TestClient

import lookup_postal_codes as postal_tool
import server


def test_postal_tool_calls_api_and_is_registered(monkeypatch):
    expected = {"matches": [{"postal_code": "00120", "label": "00120  Punavuori (Helsinki)"}]}
    seen = {}

    def fake_post(url, *, json, headers, timeout):
        seen.update(url=url, payload=json, headers=headers, timeout=timeout)
        return SimpleNamespace(raise_for_status=lambda: None, json=lambda: expected)

    monkeypatch.setenv("COURSE_KEY", "test-key")
    monkeypatch.setattr(postal_tool.httpx, "post", fake_post)
    assert postal_tool.call_postal_lookup({"area": "Punavuori"}) == expected
    assert seen == {
        "url": "http://exercise-5-fastapi:8000/postal-codes/lookup",
        "payload": {"area": "Punavuori"},
        "headers": {"X-Course-Key": "test-key"},
        "timeout": postal_tool.HTTP_TIMEOUT,
    }
    monkeypatch.setattr(server, "call_postal_lookup", lambda inputs: expected)
    tool = server.build_postal_tool()
    assert tool.name == "lookup_postal_codes"
    assert tool.parameters == postal_tool.INPUT_SCHEMA
    assert json.loads(server.lookup_postal_codes({"area": "Punavuori"})) == expected


def test_postal_tool_rejects_invalid_response(monkeypatch):
    monkeypatch.setenv("COURSE_KEY", "test-key")
    monkeypatch.setattr(postal_tool.httpx, "post", lambda *args, **kwargs: SimpleNamespace(
        raise_for_status=lambda: None, json=lambda: {"matches": "invalid"},
    ))
    with pytest.raises(ValueError, match="invalid response"):
        postal_tool.call_postal_lookup({"area": "x"})


def test_mobile_route_authenticates_and_dispatches_postal_tool(monkeypatch):
    monkeypatch.setenv("COURSE_KEY", "test-key")
    expected = {"matches": [{"postal_code": "00530", "label": "00530  Kallio (Helsinki)"}]}
    monkeypatch.setattr(server, "call_postal_lookup", lambda inputs: expected if inputs == {"area": "Kallio"} else None)
    with TestClient(server.mcp.streamable_http_app()) as client:
        url = "/mobile/postal-codes/lookup"
        assert client.post(url, json={"area": "Kallio"}).status_code == 401
        headers = {"X-Course-Key": "test-key"}
        response = client.post(url, headers=headers, json={"area": " Kallio "})
        assert response.status_code == 200
        assert response.json() == expected
        assert client.post(url, headers=headers, json={"area": " "}).status_code == 422
        assert client.post(url, headers=headers, content=b"{").status_code == 400
        assert client.post(url, headers=headers, content=b"x" * 2049).status_code == 413
        monkeypatch.delenv("COURSE_KEY")
        assert client.post(url, json={"area": "Kallio"}).status_code == 503


def test_mobile_route_reports_tool_failures(monkeypatch):
    monkeypatch.setenv("COURSE_KEY", "test-key")

    def fail(_inputs):
        raise ValueError("lookup unavailable")

    monkeypatch.setattr(server, "call_postal_lookup", fail)
    with TestClient(server.mcp.streamable_http_app()) as client:
        response = client.post("/mobile/postal-codes/lookup", headers={"X-Course-Key": "test-key"}, json={"area": "Kallio"})
    assert response.status_code == 502
