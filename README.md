# HEL Housing Hunter

[![Deploy agent](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-agent.yml/badge.svg?branch=main)](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-agent.yml)
[![Deploy FastAPI](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-fastapi.yml/badge.svg)](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-fastapi.yml)
[![Deploy MCP](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-mcp.yml/badge.svg)](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-mcp.yml)
[![Deploy web](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-web.yml/badge.svg)](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/deploy-web.yml)
[![Train housing model](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/train-housing-model.yml/badge.svg)](https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter/actions/workflows/train-housing-model.yml)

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

## Tools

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

## Automated training

The [training/](./training/) directory contains the Kubeflow pipeline and the
expected data location. Add the comma-delimited Statistics Finland CSV as
`training/data/13mu_20261201-121615.csv`; its format and required columns are
described in [training/data/README.md](./training/data/README.md). The workflow
uses the CSV at the exact commit being trained.

The **Train housing model** workflow runs on pushes to `main` that change
`training/` or the workflow, and can also be started manually from Actions.
It opens an SSH tunnel to Kubeflow (`8080`) and MLflow
(`5000`), submits and waits for the Kubeflow run, downloads the selected model
from MLflow, uploads `model.joblib` and `postal_codes.json` as a workflow
artifact, then builds and rolls out the FastAPI image. Generated model files
are not committed to the repository. Run the local trainer with
`python training/train.py`; it writes results under the ignored
`training-output/` directory. The currently tracked model files remain a
baseline for local builds; automated FastAPI deployments assemble the image
from the selected release instead.

The Kubeflow component logs experiment metrics and stores the selected
`model.joblib` and `postal_codes.json` as ordinary MLflow run artifacts and
Kubeflow outputs named `exercise-5-househunter-model` and
`exercise-5-househunter-postal-codes`. It does not log an MLflow Model,
avoiding the logged-model API that is unavailable on the course MLflow server.

Each successful training run publishes a versioned GitHub Release tagged
`housing-model-<commit>-<run-id>-<attempt>`. It contains the selected model,
postal-code mapping, a manifest with MLflow metrics and provenance, and
`SHA256SUMS`. The workflow also downloads and verifies those release assets
before its immediate deployment. Release creation requires the training
workflow's `contents: write` permission.

Later FastAPI deployments download and verify the newest published
`housing-model-*` release before building. For a manual FastAPI deployment,
provide a specific release tag to roll forward or roll back. The workflow
fails clearly if no housing-model release exists, so run training once to
publish the first release before relying on model-aware FastAPI deployments.
The short-lived Actions artifact remains available for run-level inspection;
the GitHub Release is the durable, versioned source for later deployments.

Configure these GitHub Actions **secrets**:

- `OSS_MLOPS_SSH_HOST`, `OSS_MLOPS_SSH_USER`, `OSS_MLOPS_SSH_KEY`, and
  `OSS_MLOPS_KNOWN_HOSTS` for the SSH tunnel. The known-hosts entry pins the
  SSH server identity; do not disable host-key verification.
- `OPENSHIFT_SERVER`, `OPENSHIFT_TOKEN`, and `OPENSHIFT_PROJECT` for the
  FastAPI build and rollout.

The workflow defaults to the course cluster's internal MLflow and MinIO
service URLs and Kubeflow namespace. Override them with repository Actions
**variables** `CLUSTER_MLFLOW_TRACKING_URI`,
`CLUSTER_MLFLOW_S3_ENDPOINT_URL`, and `KUBEFLOW_NAMESPACE` if needed. The
Kubeflow namespace must contain an `aws-secret` with `AWS_ACCESS_KEY_ID` and
`AWS_SECRET_ACCESS_KEY` keys for the training task's MLflow artifact storage.
The cluster must also be able to fetch the commit-pinned CSV from GitHub.
MLflow must proxy artifact downloads through port 5000 for the Actions runner
to retrieve the model. The pipeline pods use cluster-internal service URLs;
they cannot use the runner's SSH-forwarded localhost ports.

## Mobile app

The iOS-only Expo app is in [`services/mobile/`](./services/mobile/). It uses
SwiftUI-backed controls from `@expo/ui` and runs the Gemma 4 E2B instruction
model locally with MLX. The first model download is about 3.6 GB and requires
an internet connection and sufficient device storage. A native development
build is required; Expo Go does not include the local MLX module.

To run it locally, install [Bun](https://bun.sh/) and Xcode, then:

```sh
cd services/mobile
bun install
cp .env.example .env
```

Set `EXPO_PUBLIC_AGENT_URL` in `.env` to the HTTPS URL of the deployed agent
service, then run `bun run ios`. The app supports iOS 17 and later. On first
launch, download and load Gemma 4 from the home screen. Configure the agent
URL and course access password in Settings; the password is stored in iOS
secure storage. The chat is processed on-device, and only validated year,
Helsinki postal code, and housing type fields are sent to the password-gated
`/chat/predict` endpoint. The endpoint must be deployed with `COURSE_PASSWORD`
configured and connected to the housing prediction tool.
