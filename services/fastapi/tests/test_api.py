from fastapi.testclient import TestClient

import app as housing_api
from runtime import MODEL_PATH, load_artifacts, predict_housing_price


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


def test_prediction_rejects_unknown_postal_code():
    model, postal_map = load_artifacts()

    try:
        predict_housing_price(
            model,
            postal_map,
            {
                "Vuosi": 2025,
                "Postinumero": "99999",
                "Talotyyppi": "Kerrostalo yksiöt",
            },
        )
    except ValueError as exc:
        assert "Unknown Helsinki postal code '99999'" in str(exc)
    else:
        raise AssertionError("An unknown Helsinki postal code should be rejected.")
