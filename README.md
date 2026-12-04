# HEL Housing Hunter

[![Deploy agent](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-agent.yml/badge.svg?branch=main)](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-agent.yml)
[![Deploy FastAPI](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-fastapi.yml/badge.svg)](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-fastapi.yml)
[![Deploy MCP](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-mcp.yml/badge.svg)](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-mcp.yml)
[![Deploy web](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-web.yml/badge.svg)](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-web.yml)

## Team

- Carolus Palin - [Caroluspalin](https://github.com/Caroluspalin)
- Mai Huynh - [miamia9999](https://github.com/miamia9999)
- Thanh Ha Nguyen - [thanh-ha-nguyen](https://github.com/thanh-ha-nguyen)

## Why this problem

- Predicting residential price per square meter (`Neliöhinta (EUR/m2)`) across Helsinki postal code areas (`Postinumero`), years (`Vuosi`), and housing types (`Talotyyppi`) using official Statistics Finland (`13mu`) data (2015–2025) helps users and our AI agent estimate Helsinki housing prices reliably.

## Model

- **Problem Type:** Supervised regression predicting residential housing price per square meter (`Neliöhinta (EUR/m2)`) in Helsinki using official Statistics Finland (`13mu`) data (2015–2025).
- **Data Preparation:** Filtered Statistics Finland `13mu` housing data to Helsinki postal code areas (`(Helsinki)`), removed missing/suppressed entries (`..`), and retained `Vuosi`, `Postinumero`, `Talotyyppi`, and target `Neliöhinta (EUR/m2)`.
- **Features & Preprocessing:** Categorical features `Postinumero` and `Talotyyppi` (`Kerrostalo yksiöt`, `Kerrostalo kaksiot`, `Kerrostalo kolmiot+`, `Rivitalot yhteensä`) encoded via `OneHotEncoder(handle_unknown="ignore")`, with numeric `Vuosi` passed through inside a scikit-learn `Pipeline` / `ColumnTransformer`.
- **Selected Model & Artifacts:** `GradientBoosting_lr0.1_d4` (`GradientBoostingRegressor` with `n_estimators=200, max_depth=4, learning_rate=0.1`), selected with test `RMSE = 523.65 EUR/m2`, `MAE = 417.43 EUR/m2`, and `R² = 0.9075`, exported to `services/fastapi/model.joblib` alongside `services/fastapi/postal_codes.json`.

## Application

The `exercise-5-fastapi` service loads `services/fastapi/model.joblib` and the
postal-code mapping. Its `/predict` endpoint accepts `Vuosi`, `Postinumero`,
and `Talotyyppi`, and returns a housing price in EUR/m2. The housing agent
passes user requests to this API through the MCP service.

## Tools provided to the agent

The agent is offered two tools by `exercise-5-mcp`:

- `predict_housing_price` forwards `Vuosi`, `Postinumero`, and `Talotyyppi` to
  the FastAPI `/predict` endpoint with the course key and returns the model
  response.
- `calculate_mortgage` calculates an indicative fixed-rate annuity payment from
  the purchase price, down payment, annual interest rate, and term. It excludes
  fees, insurance, taxes, and other housing costs.

## Guardrails

- Predictions are estimates per square metre, not total property prices.
- The model only supports the listed year, Helsinki postal code, and housing
  type fields; unsupported housing types are rejected.
- Mortgage results are illustrative principal-and-interest calculations, not
  personalized financial advice.
- Historical-price comparisons, live listings, neighborhood facts, and other
  real-estate topics need appropriate source-backed tools before the agent can
  answer them reliably.
- The API-to-MCP request uses `X-Course-Key`; chat access is separately gated
  by the course password.

## Experiments

Experiments were tracked in **MLflow** under experiment `hel_housing_hunter_13mu` using an 80/20 train-test split (`random_state=42`) and evaluated on **RMSE**, **MAE**, and **R²**:

| Run Name | Model Type | RMSE (EUR/m2) | MAE (EUR/m2) | R² | Key Parameters |
| --- | --- | --- | --- | --- | --- |
| `GradientBoosting_lr0.1_d4` | `GradientBoostingRegressor` | `523.65` | `417.43` | `0.9075` | `n_estimators=200, max_depth=4, learning_rate=0.1` |
| `Ridge_alpha_1.0` | `Ridge` | `528.33` | `397.62` | `0.9058` | `alpha=1.0` |
| `RandomForest_n200_d15` | `RandomForestRegressor` | `1054.66` | `840.91` | `0.6246` | `n_estimators=200, max_depth=15` |

- `GradientBoosting_lr0.1_d4` achieved the best overall test fit (`RMSE: 523.65 EUR/m2`, `R²: 0.9075`).
- `Ridge_alpha_1.0` was a strong linear baseline (`RMSE: 528.33 EUR/m2`, `R²: 0.9058`) with the lowest `MAE` (`397.62 EUR/m2`).
- `RandomForest_n200_d15` had higher test error (`RMSE: 1054.66 EUR/m2`, `R²: 0.6246`) due to overfitting with `max_depth=15` on sparse one-hot features.
