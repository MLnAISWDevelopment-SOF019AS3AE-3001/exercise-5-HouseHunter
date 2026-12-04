import json
from types import SimpleNamespace

import pytest

import predict_housing_price as housing_tool
import calculate_mortgage as mortgage_tool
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


def test_mortgage_calculator_handles_zero_rate_and_full_down_payment():
    zero_rate = mortgage_tool.calculate_mortgage(
        {
            "purchase_price_eur": 240000,
            "down_payment_eur": 0,
            "annual_interest_rate_percent": 0,
            "term_years": 20,
        }
    )
    positive_rate = mortgage_tool.calculate_mortgage(
        {
            "purchase_price_eur": 240000,
            "down_payment_eur": 40000,
            "annual_interest_rate_percent": 4,
            "term_years": 25,
        }
    )
    paid_off = mortgage_tool.calculate_mortgage(
        {
            "purchase_price_eur": 240000,
            "down_payment_eur": 240000,
            "annual_interest_rate_percent": 4.5,
            "term_years": 20,
        }
    )

    assert zero_rate["monthly_payment_eur"] == 1000
    assert zero_rate["total_interest_eur"] == 0
    assert positive_rate["monthly_payment_eur"] == 1055.67
    assert positive_rate["total_interest_eur"] == 116702.1
    assert paid_off["loan_principal_eur"] == 0
    assert paid_off["monthly_payment_eur"] == 0


@pytest.mark.parametrize(
    "updates",
    [
        {"purchase_price_eur": float("nan")},
        {"down_payment_eur": -1},
        {"down_payment_eur": 250001},
        {"annual_interest_rate_percent": 101},
        {"term_years": 0},
        {"term_years": 10.5},
    ],
)
def test_mortgage_calculator_rejects_invalid_inputs(updates):
    inputs = {
        "purchase_price_eur": 250000,
        "down_payment_eur": 50000,
        "annual_interest_rate_percent": 4,
        "term_years": 25,
    }
    inputs.update(updates)

    with pytest.raises(ValueError):
        mortgage_tool.calculate_mortgage(inputs)


def test_mcp_server_exposes_mortgage_schema_and_serializes_result(monkeypatch):
    expected_result = {"monthly_payment_eur": 1000.0}
    payload = {
        "purchase_price_eur": 240000,
        "down_payment_eur": 0,
        "annual_interest_rate_percent": 0,
        "term_years": 20,
    }
    monkeypatch.setattr(
        server,
        "calculate_mortgage_result",
        lambda inputs: expected_result,
    )

    tool = server.build_mortgage_tool()
    result = server.calculate_mortgage(payload)

    assert tool.name == "calculate_mortgage"
    assert tool.parameters == mortgage_tool.INPUT_SCHEMA
    assert json.loads(result) == expected_result
