import json
import joblib
import mlflow
import mlflow.sklearn
import numpy as np
import pandas as pd
from pathlib import Path
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

ROOT = Path(__file__).resolve().parents[1]
OUTPUT_DIR = ROOT / "training-output"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

# 1. Load & clean Helsinki data
df = pd.read_csv(
    ROOT / "training/data/13mu_20261201-121615.csv",
    sep=";",
    encoding="utf-8-sig",
)
df = df[df["Postinumero"].str.contains("(Helsinki)", regex=False)].copy()
df["Neliöhinta (EUR/m2)"] = pd.to_numeric(df["Neliöhinta (EUR/m2)"], errors="coerce")
df = df.dropna(subset=["Neliöhinta (EUR/m2)"]).copy()

features = ["Vuosi", "Postinumero", "Talotyyppi"]
target = "Neliöhinta (EUR/m2)"

X = df[features]
y = df[target].astype(float)

X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.2, random_state=42
)

preprocessor = ColumnTransformer(
    transformers=[
        ("cat", OneHotEncoder(handle_unknown="ignore"), ["Postinumero", "Talotyyppi"]),
        ("num", "passthrough", ["Vuosi"]),
    ]
)

candidates = [
    ("Ridge_alpha_1.0", Ridge(alpha=1.0)),
    ("RandomForest_n200_d15", RandomForestRegressor(n_estimators=200, max_depth=15, random_state=42)),
    ("GradientBoosting_lr0.1_d4", GradientBoostingRegressor(learning_rate=0.1, max_depth=4, n_estimators=200, random_state=42)),
]

mlflow.set_experiment("hel_housing_hunter_13mu")

best_rmse = float("inf")
best_pipe = None
best_name = ""

for run_name, model in candidates:
    with mlflow.start_run(run_name=run_name):
        pipe = Pipeline([("prep", preprocessor), ("model", model)])
        pipe.fit(X_train, y_train)
        preds = pipe.predict(X_test)

        rmse = float(np.sqrt(mean_squared_error(y_test, preds)))
        mae = float(mean_absolute_error(y_test, preds))
        r2 = float(r2_score(y_test, preds))

        mlflow.log_param("model_type", type(model).__name__)
        mlflow.log_param("features", ",".join(features))
        mlflow.log_metric("rmse", rmse)
        mlflow.log_metric("mae", mae)
        mlflow.log_metric("r2", r2)
        mlflow.sklearn.log_model(
            pipe,
            name="model",
            skops_trusted_types=["sklearn.tree._tree.Tree"],
        )

        print(f"{run_name} -> RMSE: {rmse:.2f} | MAE: {mae:.2f} | R2: {r2:.4f}")

        if rmse < best_rmse:
            best_rmse = rmse
            best_pipe = pipe
            best_name = run_name

# 2. Export best model & postal code lookup outside the tracked serving files.
joblib.dump(best_pipe, OUTPUT_DIR / "model.joblib")

postal_map = {
    pc.split()[0]: pc for pc in sorted(df["Postinumero"].unique().tolist())
}
with open(OUTPUT_DIR / "postal_codes.json", "w", encoding="utf-8") as f:
    json.dump(postal_map, f, ensure_ascii=False, indent=2)

print(
    f"\nSaved best model ({best_name}, RMSE={best_rmse:.2f}) "
    "-> training-output/model.joblib"
)
