import json
from pathlib import Path
import joblib
import pandas as pd
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

app = FastAPI(title="HEL Housing Hunter Prediction API")

BASE_DIR = Path(__file__).resolve().parent
model = joblib.load(BASE_DIR / "model.joblib")

with open(BASE_DIR / "postal_codes.json", "r", encoding="utf-8") as f:
    POSTAL_MAP = json.load(f)

VALID_TYPES = {
    "Kerrostalo yksiöt",
    "Kerrostalo kaksiot",
    "Kerrostalo kolmiot+",
    "Rivitalot yhteensä",
}

class PredictionRequest(BaseModel):
    Vuosi: int
    Postinumero: str
    Talotyyppi: str

@app.get("/health")
def health():
    return {"status": "ok"}

@app.post("/predict")
def predict(req: PredictionRequest):
    pc_raw = req.Postinumero.strip()
    code_5 = pc_raw[:5]
    resolved_pc = POSTAL_MAP.get(code_5, pc_raw)

    if req.Talotyyppi not in VALID_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid Talotyyppi. Must be one of: {sorted(VALID_TYPES)}",
        )

    input_df = pd.DataFrame([{
        "Vuosi": int(req.Vuosi),
        "Postinumero": resolved_pc,
        "Talotyyppi": req.Talotyyppi,
    }])
    pred = float(model.predict(input_df)[0])

    return {
        "Vuosi": req.Vuosi,
        "Postinumero": resolved_pc,
        "Talotyyppi": req.Talotyyppi,
        "predicted_price_eur_m2": round(pred, 2),
        "unit": "EUR/m2",
    }
