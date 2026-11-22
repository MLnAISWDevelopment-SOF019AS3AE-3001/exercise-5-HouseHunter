# Wine quality agent

Exercise 4 template. This is a new application. The Exercise 2 assistant stays deployed as it is.

The agent answers from the wine notes in `api/corpus/` and can call the Exercise 3 FastAPI service through one MCP tool. The chat page has four modes. You decide which tools each mode offers. The model decides whether to call a tool it was offered.

Models, both pinned:

- Chat: `google/gemma-4-31b-it`
- Embeddings: `lightonai/modernbert-embed-large`
- API: `https://aitta-api.csc.fi/openai/v1`

`contract.json` and `request.json` are copies of the Exercise 3 files. The eleven names in the contract are the arguments of `predict_quality`. `request.json` is a row you may reuse. The sentences in the four trials are yours.

## What you change

`api/routers/agent.py`

1. Fill `MODES`. Notes offers `search_notes`. Estimate offers `predict_quality`. Both offers both. Model alone stays empty.
2. In `run_turn`, append the tool result as a tool message before the next model call.
3. Write `SCOPE_RULE` in your own words. The assistant stays on the wine notes and the quality estimate, and declines anything else.

`mcp_server/predict_quality.py`

4. `INPUT_SCHEMA` has no properties. Write the eleven measurement names from `contract.json` into it. That schema is what the agent sees.
5. `call_quality_service` raises `NotImplementedError`. POST the measurements to `QUALITY_URL` + `/predict` with the header `X-Course-Key`. The key is the `COURSE_KEY` environment variable. Return the `quality` number.

Then record four turns in `trials.md` and one route line in `deployment.txt`.

Do not commit the Aitta token, the course key, or the password.

## Branch

`main` is the shared template. Create `exercise-4-<id>` from `main` and do the exercise on that branch. Replace `<id>` with the personal id from week 1. Do not commit on `main`.

## Run locally

Put the class API token in `.env.local` (see `.env.example`). From this directory, in two terminals:

```bash
bun install
bun run dev:api
```

```bash
uv run --with mcp python mcp_server/server.py
```

The API is on port 8000. The MCP server is on port 8000 as well when it is the only Python process. For a local run of both, start the MCP server with port 8001:

```bash
uv run --with mcp python -c "from mcp_server.server import mcp; mcp.run(transport='streamable-http', host='127.0.0.1', port=8001, stateless_http=True, json_response=True)"
```

Set `MCP_URL=http://127.0.0.1:8001` for the API process. The site is on port 3000:

```bash
bun dev
```

Open the site, enter `COURSE_PASSWORD`, then open `/chat`. `/api/health` stays open. The chat does not.

Estimate and Both do nothing useful until `predict_quality.py` is finished and the Exercise 3 FastAPI service is reachable at `QUALITY_URL`.

## Deploy

See [openshift/README.md](openshift/README.md). Apply those manifests in the Rahti project from Exercise 2. The deployment names start with `exercise-4-`. They do not replace Exercise 2.
