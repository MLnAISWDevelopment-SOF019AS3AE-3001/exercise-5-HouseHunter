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
from pydantic import BaseModel, Field, field_validator

from runtime import (
    CourseKeyError,
    load_artifacts,
    predict_housing_price,
    require_course_key,
)

STATE: dict = {}


class PostalLookupRequest(BaseModel):
    area: str = Field(min_length=1, max_length=200)

    @field_validator("area")
    @classmethod
    def area_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Area must not be blank.")
        return value


class PostalMatch(BaseModel):
    postal_code: str = Field(pattern=r"^[0-9]{5}$")
    label: str = Field(min_length=1)


class PostalLookupResponse(BaseModel):
    matches: list[PostalMatch]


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


def authenticate(x_course_key: str | None) -> None:
    try:
        require_course_key(x_course_key)
    except CourseKeyError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc


@app.post("/postal-codes/lookup", response_model=PostalLookupResponse)
def lookup_postal_codes(
    payload: PostalLookupRequest,
    x_course_key: Annotated[str | None, Header()] = None,
) -> dict:
    authenticate(x_course_key)
    postal_map = STATE.get("postal_map")
    if not postal_map:
        raise HTTPException(status_code=503, detail="Postal code mapping is unavailable.")
    matches = []
    for code, label in postal_map.items():
        if not isinstance(code, str) or not isinstance(label, str):
            raise HTTPException(status_code=503, detail="Postal code mapping is invalid.")
        if len(code) != 5 or not code.isascii() or not code.isdigit() or not label.startswith(code + "  "):
            raise HTTPException(status_code=503, detail="Postal code mapping is invalid.")
        area = label[len(code):].strip()
        if area.endswith(" (Helsinki)"):
            area = area.removesuffix(" (Helsinki)")
        if payload.area.casefold() in area.casefold():
            matches.append({"postal_code": code, "label": label})
    return {"matches": matches}


@app.post("/predict")
def predict(
    payload: dict,
    x_course_key: Annotated[str | None, Header()] = None,
) -> dict:
    authenticate(x_course_key)
    try:
        return predict_housing_price(STATE["model"], STATE["postal_map"], payload)
    except KeyError as exc:
        raise HTTPException(status_code=400, detail=f"missing field {exc.args[0]}") from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
