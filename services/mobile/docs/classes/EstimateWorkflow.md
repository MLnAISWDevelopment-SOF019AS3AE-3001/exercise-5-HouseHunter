# EstimateWorkflow

[Overview](../README.md) · [Source](../../src/features/estimate/EstimateWorkflow.ts) · [Tests](../../src/tests/screen-workflows.test.ts)

## Description

Coordinates the guided estimate request independently of React rendering.

## Why

The form needs to validate its input before loading settings or contacting the
service, while keeping the request sequence testable.

## How

The [estimate screen](../../src/app/estimate.tsx) constructs the class with
`load` and `request` functions. It calls
`submit(year, postal, type, signal, onValidated)`. The workflow converts a
four-digit year, trims the postal code, validates the input, invokes
`onValidated`, loads settings, and forwards the abort signal to the request.
It returns the prediction and propagates validation, storage, and request
errors for the screen to display.

```mermaid
sequenceDiagram
  participant Screen
  participant Workflow as EstimateWorkflow
  participant Validator as PredictionValidator
  participant Settings as SettingsStore
  participant Client as PredictionClient
  Screen->>Workflow: submit(form values, signal, onValidated)
  Workflow->>Validator: validateInput(normalized values)
  Validator-->>Workflow: Valid input
  Workflow-->>Screen: onValidated()
  Workflow->>Settings: loadSettings()
  Settings-->>Workflow: Connection settings
  Workflow->>Client: predict(connection, input, signal)
  Client-->>Workflow: Prediction or error
  Workflow-->>Screen: Prediction or error
```

## See also

- [PredictionValidator](PredictionValidator.md) — validates the form input.
- [SettingsStore](SettingsStore.md) — provides the connection settings.
- [PredictionClient](PredictionClient.md) — requests the estimate.
