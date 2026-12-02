"""The price tool for HouseHunter.

INPUT_SCHEMA is what the agent sees. call_price_service runs when the tool
is called: it POSTs the inputs to the HouseHunter backend and returns the
price per m2 from the deployed model.

TODO (Sunday): confirm with the backend
- the field names and year range the model takes
- the response field name (here: price_per_m2)
- the service URL and whether a key header is needed
"""

from __future__ import annotations

import os
from typing import Any

import httpx

PRICE_URL = os.environ.get("PRICE_URL", "http://exercise-5-backend:8000").rstrip("/")
PREDICT_PATH = "/predict"
KEY_HEADER = "X-Course-Key"
HTTP_TIMEOUT = httpx.Timeout(30.0)

HOUSE_TYPES = [
    "Kerrostalo yksiöt",
    "Kerrostalo kaksiot",
    "Kerrostalo kolmiot+",
    "Rivitalot yhteensä",
]

TOOL_DESCRIPTION = (
    "Estimate the price per square metre (EUR/m2) of an old apartment in a "
    "Helsinki postcode area, for one house type and year. Returns the number "
    "from the deployed model. Do not calculate a price yourself."
)

# The agent sees this schema. It does not see the Python function.
INPUT_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "postcode": {
            "type": "string",
            "pattern": "^[0-9]{5}$",
            "description": "Five-digit Helsinki postcode, e.g. 00510.",
        },
        "house_type": {
            "type": "string",
            "enum": HOUSE_TYPES,
            "description": "Studio, two-room, three-room+ apartment, or row house.",
        },
        "year": {
            "type": "integer",
            "minimum": 2015,
            "maximum": 2025,
            "description": "Year of the price. Use 2025 if the user does not say.",
        },
    },
    "required": ["postcode", "house_type", "year"],
    "additionalProperties": False,
}


def call_price_service(inputs: dict[str, Any]) -> float:
    """POST the inputs to the backend and return the price per m2."""
    headers = {}
    key = os.environ.get("COURSE_KEY")
    if key:
        headers[KEY_HEADER] = key
    with httpx.Client(timeout=HTTP_TIMEOUT) as client:
        response = client.post(PRICE_URL + PREDICT_PATH, json=inputs, headers=headers)
        response.raise_for_status()
        data = response.json()
    return float(data["price_per_m2"])
