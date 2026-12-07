"""Wrap the Helsinki housing regression pipeline and postal code mapping."""

from __future__ import annotations

import json
import os
from pathlib import Path

import joblib
import pandas as pd

ROOT = Path(__file__).resolve().parent
MODEL_PATH = ROOT / "model.joblib"
POSTAL_CODES_PATH = ROOT / "postal_codes.json"

# The model was trained on 13mu data for these years only.
MIN_VUOSI = 2015
MAX_VUOSI = 2025

VALID_TALOTYYPPI = {
    "Kerrostalo yksiöt",
    "Kerrostalo kaksiot",
    "Kerrostalo kolmiot+",
    "Rivitalot yhteensä",
}


class CourseKeyError(Exception):
    """The course key is missing, wrong, or not configured."""


def load_artifacts():
    """Load trained housing pipeline and postal code lookup map."""
    if not MODEL_PATH.is_file():
        raise FileNotFoundError(f"Missing model artifact: {MODEL_PATH}")
    model = joblib.load(MODEL_PATH)

    postal_map: dict[str, str] = {}
    if POSTAL_CODES_PATH.is_file():
        with open(POSTAL_CODES_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
            if isinstance(data, dict):
                postal_map = {str(k).strip(): str(v).strip() for k, v in data.items()}

    return model, postal_map


def predict_housing_price(model, postal_map: dict[str, str], payload: dict) -> dict:
    """Validate inputs (Vuosi, Postinumero, Talotyyppi) and predict EUR/m2."""
    for field in ("Vuosi", "Postinumero", "Talotyyppi"):
        if field not in payload:
            raise KeyError(field)

    vuosi = int(payload["Vuosi"])
    if not MIN_VUOSI <= vuosi <= MAX_VUOSI:
        raise ValueError(
            f"Vuosi {vuosi} is outside the training data. "
            f"Must be between {MIN_VUOSI} and {MAX_VUOSI}."
        )

    pc_raw = str(payload["Postinumero"]).strip()
    code_5 = pc_raw[:5]
    # Without this check an unknown postcode (e.g. Espoo) still gets a price,
    # because the encoder ignores unknown categories and the model guesses.
    if postal_map and code_5 not in postal_map:
        raise ValueError(
            f"Postinumero '{code_5}' is not a supported Helsinki postal code area."
        )
    resolved_pc = postal_map.get(code_5, postal_map.get(pc_raw, pc_raw))

    talotyyppi = str(payload["Talotyyppi"]).strip()
    if talotyyppi not in VALID_TALOTYYPPI:
        raise ValueError(
            f"Invalid Talotyyppi '{talotyyppi}'. Must be one of: {sorted(VALID_TALOTYYPPI)}"
        )

    input_df = pd.DataFrame(
        [
            {
                "Vuosi": vuosi,
                "Postinumero": resolved_pc,
                "Talotyyppi": talotyyppi,
            }
        ]
    )
    pred = float(model.predict(input_df)[0])

    return {
        "Vuosi": vuosi,
        "Postinumero": resolved_pc,
        "Talotyyppi": talotyyppi,
        "predicted_price_eur_m2": round(pred, 2),
        "Neliöhinta (EUR/m2)": round(pred, 2),
        "unit": "EUR/m2",
    }


def require_course_key(header_value: str | None) -> None:
    """Raise CourseKeyError unless header_value matches COURSE_KEY when configured."""
    expected = os.environ.get("COURSE_KEY", "")
    if not expected:
        return
    if header_value is None or header_value != expected:
        raise CourseKeyError("missing or wrong course key")
