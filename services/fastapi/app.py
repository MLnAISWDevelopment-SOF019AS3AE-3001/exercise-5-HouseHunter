"""FastAPI server for HEL Housing Hunter price predictions."""

from __future__ import annotations

import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from fastapi import FastAPI, Header, HTTPException

from runtime import (
    CourseKeyError,
    load_artifacts,
    predict_housing_price,
    require_course_key,
)

STATE: dict = {}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    model, postal_map = load_artifacts()
    STATE["model"] = model
    STATE["postal_map"] = postal_map
    yield


app = FastAPI(title="HEL Housing Hunter Prediction API", lifespan=lifespan)


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/predict")
def predict(
    payload: dict,
    x_course_key: Annotated[str | None, Header()] = None,
) -> dict:
    try:
        require_course_key(x_course_key)
    except CourseKeyError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    try:
        return predict_housing_price(STATE["model"], STATE["postal_map"], payload)
    except KeyError as exc:
        raise HTTPException(status_code=400, detail=f"missing field {exc.args[0]}") from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
