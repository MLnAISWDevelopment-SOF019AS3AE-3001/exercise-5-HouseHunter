import json
import pytest
from fastapi.testclient import TestClient

import app as housing_api
from runtime import MODEL_PATH, POSTAL_CODES_PATH, load_artifacts, predict_housing_price


class FakeModel:
    def predict(self, frame):
        assert frame.to_dict(orient="records") == [
            {
                "Vuosi": 2025,
                "Postinumero": "00100  Helsinki keskusta",
                "Talotyyppi": "Kerrostalo yksiöt",
            }
        ]
        return [8123.456]


def test_shipped_model_predicts_a_housing_price():
    assert MODEL_PATH.is_file()
    model, postal_map = load_artifacts()

    result = predict_housing_price(
        model,
        postal_map,
        {
            "Vuosi": 2025,
            "Postinumero": "00100",
            "Talotyyppi": "Kerrostalo yksiöt",
        },
    )

    assert result["predicted_price_eur_m2"] > 0
    assert result["unit"] == "EUR/m2"


def test_predict_endpoint_uses_housing_fields_and_course_key(monkeypatch):
    monkeypatch.setenv("COURSE_KEY", "test-key")
    monkeypatch.setattr(
        housing_api,
        "load_artifacts",
        lambda: (FakeModel(), {"00100": "00100  Helsinki keskusta"}),
    )

    with TestClient(housing_api.app) as client:
        response = client.post(
            "/predict",
            headers={"X-Course-Key": "test-key"},
            json={
                "Vuosi": 2025,
                "Postinumero": "00100",
                "Talotyyppi": "Kerrostalo yksiöt",
            },
        )

    assert response.status_code == 200
    assert response.json() == {
        "Vuosi": 2025,
        "Postinumero": "00100  Helsinki keskusta",
        "Talotyyppi": "Kerrostalo yksiöt",
        "predicted_price_eur_m2": 8123.46,
        "Neliöhinta (EUR/m2)": 8123.46,
        "unit": "EUR/m2",
    }


def test_predict_endpoint_rejects_missing_course_key(monkeypatch):
    monkeypatch.setenv("COURSE_KEY", "test-key")
    monkeypatch.setattr(
        housing_api,
        "load_artifacts",
        lambda: (FakeModel(), {"00100": "00100  Helsinki keskusta"}),
    )

    with TestClient(housing_api.app) as client:
        response = client.post(
            "/predict",
            json={
                "Vuosi": 2025,
                "Postinumero": "00100",
                "Talotyyppi": "Kerrostalo yksiöt",
            },
        )

    assert response.status_code == 401


def test_unknown_postcode_is_rejected():
    model, postal_map = load_artifacts()

    with pytest.raises(ValueError, match="not a supported Helsinki postal code"):
        predict_housing_price(
            model,
            postal_map,
            {"Vuosi": 2025, "Postinumero": "02100", "Talotyyppi": "Kerrostalo kaksiot"},
        )


@pytest.mark.parametrize("vuosi", [2014, 2030])
def test_year_outside_training_data_is_rejected(vuosi):
    model, postal_map = load_artifacts()

    with pytest.raises(ValueError, match="outside the training data"):
        predict_housing_price(
            model,
            postal_map,
            {"Vuosi": vuosi, "Postinumero": "00100", "Talotyyppi": "Kerrostalo kaksiot"},
        )


def test_predict_endpoint_returns_400_for_unknown_postcode(monkeypatch):
    monkeypatch.delenv("COURSE_KEY", raising=False)

    with TestClient(housing_api.app) as client:
        response = client.post(
            "/predict",
            json={"Vuosi": 2025, "Postinumero": "02100", "Talotyyppi": "Kerrostalo kaksiot"},
        )

    assert response.status_code == 400
    assert "Helsinki postal code" in response.json()["detail"]


def test_postal_lookup_matches_area_case_insensitively_and_preserves_codes(monkeypatch):
    monkeypatch.setenv("COURSE_KEY", "test-key")
    monkeypatch.setattr(
        housing_api, "load_artifacts",
        lambda: (FakeModel(), {
            "00120": "00120  Punavuori - Bulevardi (Helsinki)",
            "00150": "00150  Punavuori - Eira (Helsinki)",
            "00220": "00220  Jätkäsaari (Helsinki)",
        }),
    )
    with TestClient(housing_api.app) as client:
        headers = {"X-Course-Key": "test-key"}
        response = client.post("/postal-codes/lookup", headers=headers, json={"area": " PUNAVUORI "})
        assert response.status_code == 200
        assert response.json() == {"matches": [
            {"postal_code": "00120", "label": "00120  Punavuori - Bulevardi (Helsinki)"},
            {"postal_code": "00150", "label": "00150  Punavuori - Eira (Helsinki)"},
        ]}
        assert client.post("/postal-codes/lookup", headers=headers, json={"area": "JÄTKÄ"}).json()["matches"][0]["postal_code"] == "00220"
        assert client.post("/postal-codes/lookup", headers=headers, json={"area": "Helsinki"}).json() == {"matches": []}
        assert client.post("/postal-codes/lookup", headers=headers, json={"area": "no match"}).json() == {"matches": []}
        assert client.post("/postal-codes/lookup", headers=headers, json={"area": "  "}).status_code == 422
        assert client.post("/postal-codes/lookup", json={"area": "Punavuori"}).status_code == 401


def test_postal_lookup_reports_unavailable_or_invalid_map(monkeypatch):
    monkeypatch.setenv("COURSE_KEY", "test-key")
    for mapping in ({}, {"bad": "bad label"}):
        monkeypatch.setattr(housing_api, "load_artifacts", lambda: (FakeModel(), mapping))
        with TestClient(housing_api.app) as client:
            response = client.post("/postal-codes/lookup", headers={"X-Course-Key": "test-key"}, json={"area": "x"})
        assert response.status_code == 503


def test_postal_lookup_uses_the_shipped_area_mapping(monkeypatch):
    mapping = json.loads(POSTAL_CODES_PATH.read_text(encoding="utf-8"))
    monkeypatch.delenv("COURSE_KEY", raising=False)
    monkeypatch.setattr(housing_api, "load_artifacts", lambda: (FakeModel(), mapping))
    with TestClient(housing_api.app) as client:
        response = client.post("/postal-codes/lookup", json={"area": "Punavuori"})
    assert response.status_code == 200
    assert [match["postal_code"] for match in response.json()["matches"]] == ["00120", "00150"]
