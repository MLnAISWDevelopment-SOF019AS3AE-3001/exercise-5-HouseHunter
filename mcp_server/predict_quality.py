"""The quality tool. Two names in this file are unfinished.

INPUT_SCHEMA is what the agent sees. It ships with no arguments.
Add one property for each name in contract.json. Each property is
{"type": "number"}. List those same names in "required".

call_quality_service runs when the tool is called. It does not make
the HTTP request yet. POST the measurements to QUALITY_URL + PREDICT_PATH.
The header name is KEY_HEADER. The header value is the COURSE_KEY
environment variable. Return the quality number from the JSON body.
httpx is installed. Do not put the key in a prompt.
"""

from __future__ import annotations

import os
from typing import Any

import httpx

QUALITY_URL = os.environ.get("QUALITY_URL", "http://exercise-3-fastapi:8000").rstrip("/")
PREDICT_PATH = "/predict"
KEY_HEADER = "X-Course-Key"
HTTP_TIMEOUT = httpx.Timeout(30.0)

TOOL_DESCRIPTION = (
    "Estimate the sensory quality of one wine from its eleven laboratory "
    "measurements. Return the quality number from the deployed model. "
    "Do not calculate a quality number yourself."
)

# The agent sees this schema. It does not see the Python function.
INPUT_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {},
    "required": [],
    "additionalProperties": False,
}


def call_quality_service(measurements: dict[str, Any]) -> float:
    """POST the measurements and return the quality number.

    Use httpx.Client(timeout=HTTP_TIMEOUT). Send `measurements` as the JSON body.
    Read COURSE_KEY from the environment. Return the quality field as a float.
    """
    timeout = HTTP_TIMEOUT
    raise NotImplementedError(
        "Send POST /predict with httpx "
        f"(timeout {timeout}) for {len(measurements)} measurements "
        "and return the quality number."
    )
