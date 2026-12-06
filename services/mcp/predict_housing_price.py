"""Call the secured housing-price prediction API."""

from __future__ import annotations

import os
from typing import Any

import httpx

MODEL_URL = os.environ.get("MODEL_URL", "http://exercise-5-fastapi:8000").rstrip("/")
PREDICT_PATH = "/predict"
KEY_HEADER = "X-Course-Key"
HTTP_TIMEOUT = httpx.Timeout(30.0)

TALOTYYPPI_VALUES = (
    "Kerrostalo yksiöt",
    "Kerrostalo kaksiot",
    "Kerrostalo kolmiot+",
    "Rivitalot yhteensä",
)

TOOL_DESCRIPTION = (
    "Predict Helsinki housing price per square metre for the supplied year, "
    "postal code, and housing type. Only years 2015-2025 and Helsinki postal "
    "codes are supported; the API rejects anything else. Use the API result; "
    "never invent or calculate a prediction."
)

INPUT_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "Vuosi": {
            "type": "integer",
            "minimum": 2015,
            "maximum": 2025,
            "description": "Year to estimate, 2015-2025 (the training data range).",
        },
        "Postinumero": {
            "type": "string",
            "pattern": "^00[0-9]{3}$",
            "description": "Helsinki postal code (00xxx), for example 00100.",
        },
        "Talotyyppi": {
            "type": "string",
            "enum": list(TALOTYYPPI_VALUES),
            "description": "Housing type to estimate.",
        },
    },
    "required": ["Vuosi", "Postinumero", "Talotyyppi"],
    "additionalProperties": False,
}


def call_housing_service(inputs: dict[str, Any]) -> dict[str, Any]:
    """POST housing inputs and return the FastAPI prediction response."""
    response = httpx.post(
        f"{MODEL_URL}{PREDICT_PATH}",
        json=inputs,
        headers={KEY_HEADER: os.environ["COURSE_KEY"]},
        timeout=HTTP_TIMEOUT,
    )
    response.raise_for_status()
    result = response.json()
    if not isinstance(result, dict):
        raise ValueError("Housing prediction API returned a non-object response.")
    return result
