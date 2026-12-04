# HEL Housing Hunter

## Team

- **Member 1 (Data & ML Engineer):** Dataset preparation (`13mu`), model training & MLflow tracking, model selection, and `Model` / `Experiments` documentation.
- **Member 2 (Deployment & Backend Engineer):** _To be completed by Member 2._
- **Member 3 (AI Agent & Integration Engineer):** _To be completed by Member 3._

## Why this problem

- Predicting residential price per square meter (`Neliöhinta (EUR/m2)`) across Helsinki postal codes (`Postinumero`), years (`Vuosi`), and housing types (`Talotyyppi`) using official Statistics Finland (`Tilastokeskus`) `13mu` data helps prospective renters and buyers evaluate housing costs in Helsinki.

## Model

- **Problem Type:** Supervised Regression — predicting residential price per square meter (`Neliöhinta (EUR/m2)`) in Helsinki.
- **Dataset:** Statistics Finland (`Tilastokeskus`) housing price dataset (`13mu`), filtered to Helsinki areas (`(Helsinki)`) with missing values (`..`) removed.
- **Input Features & Target:**
  - **Features:** `Vuosi` (year, numeric), `Postinumero` (Helsinki postal code, categorical), `Talotyyppi` (`Kerrostalo yksiöt`, `Kerrostalo kaksiot`, `Kerrostalo kolmiot+`, `Rivitalot yhteensä`, categorical).
  - **Target:** `Neliöhinta (EUR/m2)` (float).
- **Pipeline:** `ColumnTransformer` applying `OneHotEncoder(handle_unknown="ignore")` to `Postinumero` and `Talotyyppi`, passing `Vuosi` through unchanged, paired with scikit-learn regression estimators inside a `Pipeline`.
- **Selected Best Model:** `GradientBoosting_lr0.1_d4` (`GradientBoostingRegressor` with `learning_rate=0.1, max_depth=4, n_estimators=200`), selected based on lowest test `RMSE` (`523.65 EUR/m2`) and highest `R²` (`0.9075`), exported to `services/fastapi/model.joblib` along with `services/fastapi/postal_codes.json`.

## Application

_To be completed by Member 3._

## Tools

_To be completed by Member 3._

## Guardrails

_To be completed by Member 3._

## Experiments

Experiments were tracked in **MLflow** under experiment `hel_housing_hunter_13mu` using an 80/20 train-test split (`random_state=42`). Models were evaluated with regression metrics (**RMSE**, **MAE**, and **R²**):

| Run Name | Model Type | RMSE (EUR/m2) | MAE (EUR/m2) | R² | Key Parameters |
| --- | --- | --- | --- | --- | --- |
| `GradientBoosting_lr0.1_d4` | `GradientBoostingRegressor` | `523.65` | `417.43` | `0.9075` | `n_estimators=200, max_depth=4, learning_rate=0.1` |
| `Ridge_alpha_1.0` | `Ridge` | `528.33` | `397.62` | `0.9058` | `alpha=1.0` |
| `RandomForest_n200_d15` | `RandomForestRegressor` | `1054.66` | `840.91` | `0.6246` | `n_estimators=200, max_depth=15` |

- `GradientBoosting_lr0.1_d4` achieved the lowest `RMSE` (`523.65 EUR/m2`) and highest `R²` (`0.9075`).
- `Ridge_alpha_1.0` was a close linear baseline (`RMSE: 528.33 EUR/m2`, `R²: 0.9058`) with the lowest `MAE` (`397.62 EUR/m2`).
- `RandomForest_n200_d15` scored worse on the test split (`RMSE: 1054.66 EUR/m2`, `R²: 0.6246`) due to overfitting with `max_depth=15` on sparse one-hot features.
