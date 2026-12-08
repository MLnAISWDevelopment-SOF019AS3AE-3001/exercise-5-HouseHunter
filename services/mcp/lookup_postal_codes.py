"""Look up area names through the housing API."""

from __future__ import annotations

import os
from typing import Any

import httpx

try:
    from predict_housing_price import HTTP_TIMEOUT, KEY_HEADER, MODEL_URL
except ImportError:
    from services.mcp.predict_housing_price import HTTP_TIMEOUT, KEY_HEADER, MODEL_URL

TOOL_DESCRIPTION = (
    "Look up Helsinki postal codes by area name. Returns every matching code; "
    "if multiple codes match, ask the user to choose before predicting."
)
INPUT_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "area": {"type": "string", "minLength": 1, "description": "Helsinki area name supplied by the user."},
    },
    "required": ["area"],
    "additionalProperties": False,
}


def call_postal_lookup(inputs: dict[str, Any]) -> dict[str, Any]:
    response = httpx.post(
        f"{MODEL_URL}/postal-codes/lookup",
        json=inputs,
        headers={KEY_HEADER: os.environ["COURSE_KEY"]},
        timeout=HTTP_TIMEOUT,
    )
    response.raise_for_status()
    result = response.json()
    if not isinstance(result, dict) or not isinstance(result.get("matches"), list):
        raise ValueError("Postal code API returned an invalid response.")
    return result
