"""Ad hoc server. FastAPI publishes the routes. runtime.py wraps the model files."""

from __future__ import annotations

import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from fastapi import FastAPI, Header, HTTPException

from runtime import (
    CourseKeyError,
    features_in_order,
    load_artifacts,
    quality_from_row,
    require_course_key,
)

STATE: dict = {}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    scaler, model = load_artifacts()
    STATE["scaler"] = scaler
    STATE["model"] = model
    yield


app = FastAPI(lifespan=lifespan)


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
        row = features_in_order(payload)
    except KeyError as exc:
        raise HTTPException(status_code=400, detail=f"missing column {exc.args[0]}") from exc
    quality = quality_from_row(STATE["scaler"], STATE["model"], row)
    return {"quality": float(quality)}
