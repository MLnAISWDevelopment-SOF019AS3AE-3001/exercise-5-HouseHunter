# ML and AI Software Development Course Team Project: House Hunter Team

[![Deploy agent](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-agent.yml/badge.svg?branch=main)](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-agent.yml)[![Deploy FastAPI](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-fastapi.yml/badge.svg)](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-fastapi.yml)[![Deploy MCP](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-mcp.yml/badge.svg)](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-mcp.yml)[![Deploy web](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-web.yml/badge.svg)](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-web.yml)

**HELSINKI HOUSING HUNTER** is an AI-assisted housing price estimation application developed by our team, House Hunter, for the [ML and AI Software Development course](https://hhmoodle.haaga-helia.fi/course/view.php?id=49578). It estimates apartment and housing price per square meter (EUR/m2) across Helsinki postal code areas using a deployed machine learning model trained on official Statistics Finland (13mu) data (2015–2025) and integrated into a scope-guarded agent workflow.

## Team 
-   Carolus Palin - [Caroluspalin](https://github.com/Caroluspalin)
-   Mai Huynh - [miamia9999](https://github.com/miamia9999)
-   Thanh Ha Nguyen - [thanh-ha-nguyen](https://github.com/thanh-ha-nguyen)

## Why this problem
TBD

## Model 
- **Problem Type:** Supervised regression predicting residential housing price per square meter (Neliöhinta (EUR/m2)) across Helsinki postal code areas using official Statistics Finland (13mu) data (2015–2025).
- **Data Preparation:** Filtered Statistics Finland '13mu' housing price data to Helsinki areas (Helsinki), removed missing/suppressed entries, and retained 'Vuosi', 'Postinumero', 'Talotyyppi', and target 'Neliöhinta (EUR/m2)'.
- **Features & Preprocessing:** Categorical features 'Postinumero' (Helsinki postal codes) and 'Talotyyppi' ('Kerrostalo yksiöt', 'Kerrostalo kaksiot', 'Kerrostalo kolmiot+', 'Rivitalot yhteensä') encoded via 'OneHotEncoder(handle_unknown="ignore")', with numeric feature 'Vuosi' passed through in a scikit-learn 'Pipeline' / 'ColumnTransformer'.
- **Selected Model & Artifacts:** 'GradientBoosting_lr0.1_d4' ('GradientBoostingRegressor' with 'n_estimators=200, max_depth=4, learning_rate=0.1'), achieving test 'RMSE = 523.65 EUR/m2', 'MAE = 417.43 EUR/m2', and 'R² = 0.9075', exported to 'services/fastapi/model.joblib' alongside 'services/fastapi/postal_codes.json'.

## Application
TBD

## Tools
TBD

## Guardrails
TBD

## Experiments

Experiments were tracked in **MLflow** under experiment 'hel_housing_hunter_13mu' using an 80/20 train-test split ('random_state=42') and evaluated on **RMSE**, **MAE**, and **R²**:

| Run Name | Model Type | RMSE (EUR/m2) | MAE (EUR/m2) | R² | Key Parameters |
| --- | --- | --- | --- | --- | --- |
| 'GradientBoosting_lr0.1_d4' | 'GradientBoostingRegressor' | '523.65' | '417.43' | '0.9075' | 'n_estimators=200, max_depth=4, learning_rate=0.1' |
| 'Ridge_alpha_1.0' | 'Ridge' | '528.33' | '397.62' | '0.9058' | 'alpha=1.0' |
| 'RandomForest_n200_d15' | 'RandomForestRegressor' | '1054.66' | '840.91' | '0.6246' | 'n_estimators=200, max_depth=15' |

- 'GradientBoosting_lr0.1_d4' achieved the best overall test fit ('RMSE: 523.65 EUR/m2', 'R²: 0.9075').
- 'Ridge_alpha_1.0' performed nearly as well ('RMSE: 528.33 EUR/m2', 'R²: 0.9058') and achieved the lowest 'MAE' ('397.62 EUR/m2').
- 'RandomForest_n200_d15' had higher test error ('RMSE: 1054.66 EUR/m2', 'R²: 0.6246') due to overfitting with 'max_depth=15' on sparse one-hot encoded features.

## Service layout

- [`services/web/`](./services/web/) contains the Next.js app, its assets, dependencies, Dockerfile, and deployment manifest.
- [`services/agent/`](./services/agent/) contains the agent API, Python project config, Dockerfile, and deployment manifest.
- [`services/mcp/`](./services/mcp/) contains the MCP server, dependencies, Dockerfile, and deployment manifest.
- [`services/fastapi/`](./services/fastapi/) contains the prediction API, runtime/model artifacts, Dockerfile, and deployment manifest.

Each service has an independent GitHub Actions workflow. Changes under one service directory trigger that service; common OpenShift resources remain under [`openshift/`](./openshift/) and apply without rebuilding images.

Run web commands from `services/web/` (for example, `bun dev` or `bun run dev:all`). The web package's `dev:api` script starts the agent API from `services/agent/`.
