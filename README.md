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
TBD

## Application
TBD

## Tools
TBD

## Guardrails
TBD

## Experiments
TBD

## Service layout

- [`services/web/`](./services/web/) contains the Next.js app, its assets, dependencies, Dockerfile, and deployment manifest.
- [`services/agent/`](./services/agent/) contains the agent API, Python project config, Dockerfile, and deployment manifest.
- [`services/mcp/`](./services/mcp/) contains the MCP server, dependencies, Dockerfile, and deployment manifest.
- [`services/fastapi/`](./services/fastapi/) contains the prediction API, runtime/model artifacts, Dockerfile, and deployment manifest.

Each service has an independent GitHub Actions workflow. Changes under one service directory trigger that service; common OpenShift resources remain under [`openshift/`](./openshift/) and apply without rebuilding images.

Run web commands from `services/web/` (for example, `bun dev` or `bun run dev:all`). The web package's `dev:api` script starts the agent API from `services/agent/`.
