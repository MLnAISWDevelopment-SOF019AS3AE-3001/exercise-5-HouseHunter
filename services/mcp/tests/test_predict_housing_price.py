import json
from types import SimpleNamespace

import pytest

import predict_housing_price as housing_tool
import server


def test_housing_tool_posts_prediction_inputs_with_course_key(monkeypatch):
    expected_result = {
        "predicted_price_eur_m2": 8123.45,
        "unit": "EUR/m2",
    }
    seen = {}

    def fake_post(url, *, json, headers, timeout):
        seen.update(url=url, json=json, headers=headers, timeout=timeout)
        return SimpleNamespace(
            raise_for_status=lambda: None,
            json=lambda: expected_result,
        )

    monkeypatch.setenv("COURSE_KEY", "test-key")
    monkeypatch.setattr(housing_tool.httpx, "post", fake_post)
    payload = {
        "Vuosi": 2025,
        "Postinumero": "00100",
        "Talotyyppi": "Kerrostalo yksiöt",
    }

    result = housing_tool.call_housing_service(payload)

    assert result == expected_result
    assert seen["url"] == "http://exercise-5-fastapi:8000/predict"
    assert seen["json"] == payload
    assert seen["headers"] == {"X-Course-Key": "test-key"}
    assert seen["timeout"] == housing_tool.HTTP_TIMEOUT


def test_housing_tool_rejects_non_object_api_response(monkeypatch):
    monkeypatch.setenv("COURSE_KEY", "test-key")
    monkeypatch.setattr(
        housing_tool.httpx,
        "post",
        lambda *args, **kwargs: SimpleNamespace(
            raise_for_status=lambda: None,
            json=lambda: ["not", "an", "object"],
        ),
    )

    with pytest.raises(ValueError, match="non-object response"):
        housing_tool.call_housing_service({})


def test_mcp_server_exposes_housing_schema_and_serializes_api_result(monkeypatch):
    expected_result = {
        "predicted_price_eur_m2": 8123.45,
        "unit": "EUR/m2",
    }
    payload = {
        "Vuosi": 2025,
        "Postinumero": "00100",
        "Talotyyppi": "Kerrostalo yksiöt",
    }
    def fake_call(inputs):
        assert inputs == payload
        return expected_result

    monkeypatch.setattr(server, "call_housing_service", fake_call)

    tool = server.build_tool()
    result = server.predict_housing_price(payload)

    assert tool.name == "predict_housing_price"
    assert tool.parameters == housing_tool.INPUT_SCHEMA
    assert json.loads(result) == expected_result
