"""Wrap the two pickle files as one prediction.

Exercise 1 fits a StandardScaler in the preprocess step and an ElasticNet in
the train step. The model file expects scaled numbers, in the column order
recorded in contract.json. A request carries the raw laboratory measurements.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

import joblib
import numpy as np

ROOT = Path(__file__).resolve().parent
SCALER_PATH = ROOT / "model" / "scaler.pkl"
MODEL_PATH = ROOT / "model" / "model.pkl"
CONTRACT_PATH = ROOT / "contract.json"


class CourseKeyError(Exception):
    """The course key is missing, wrong, or not configured."""


def load_artifacts():
    """Return (scaler, model) loaded from the two pickle files.

    The scaler was fit first. The model was fit on the scaler's output.
    Both files have to be loaded before a request can be scored.
    """
    if not SCALER_PATH.is_file() or not MODEL_PATH.is_file():
        raise FileNotFoundError("model/scaler.pkl and model/model.pkl are required")
    scaler = joblib.load(SCALER_PATH)
    model = joblib.load(MODEL_PATH)
    return scaler, model

def features_in_order(payload: dict) -> list[float]:
    """Build one row in contract.json column order.

    sklearn receives numbers, not the JSON names. The names only choose the order.
    Raise KeyError(name) when a column is missing.
    """
    contract = json.loads(CONTRACT_PATH.read_text(encoding="utf-8"))
    row = []
    for name in contract["columns"]:
        if name not in payload:
            raise KeyError(name)
        row.append(float(payload[name]))
    return row

def quality_from_row(scaler, model, row: list[float]) -> float:
    """Scale the raw row, predict, and return a Python float.

    The model file does not scale. Passing the raw measurements in skips the
    preprocess step from Exercise 1.
    """
    scaled = scaler.transform(np.array([row], dtype=float))
    return float(model.predict(scaled)[0])

def require_course_key(header_value: str | None) -> None:
    """Raise CourseKeyError unless header_value matches the COURSE_KEY environment variable.

    An empty COURSE_KEY raises CourseKeyError("COURSE_KEY is not set").
    A missing or different header raises CourseKeyError("missing or wrong course key").
    Do not print the key.
    """
    expected = os.environ.get("COURSE_KEY", "")
    if not expected:
        raise CourseKeyError("COURSE_KEY is not set")
    if header_value is None or header_value != expected:
        raise CourseKeyError("missing or wrong course key")