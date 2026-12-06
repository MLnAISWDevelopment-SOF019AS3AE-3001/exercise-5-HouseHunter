# PredictionClient

[Overview](../README.md) · [Source](../../src/features/prediction/PredictionClient.ts) · [Tests](../../src/features/prediction/prediction.test.ts)

## Description

Sends a validated housing prediction request and checks the service response.

## Why

Both the estimate form and chat need the same authenticated API contract,
response checks, timeout, and cancellation handling.

## How

Call the `predict(connection, input, signal?)` delegate, or construct
`PredictionClient` with an optional fetch-compatible function for testing.
The connection contains the HTTPS base URL and course key. The client posts
JSON to `/predict` with `X-Course-Key`, refuses redirects, and validates the
returned price, unit, and property details. It returns a `Prediction`, or
rejects on validation, HTTP, network, invalid-response, cancellation, or
30-second timeout errors.

```mermaid
sequenceDiagram
  participant Caller
  participant Client as PredictionClient
  participant Validator as PredictionValidator
  participant API as Prediction service
  Caller->>Client: predict(connection, input, signal)
  Client->>Validator: Validate input and URL
  Validator-->>Client: Validated values
  Client->>API: POST /predict with course key
  API-->>Client: Response
  Client->>Client: Check response contract
  Client-->>Caller: Prediction or error
```

## See also

- [PredictionValidator](PredictionValidator.md) — validates input and service URLs.
- [EstimateWorkflow](EstimateWorkflow.md) — requests guided estimates.
- [ChatWorkflow](ChatWorkflow.md) — provides prediction requests to the agent.
