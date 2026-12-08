# PredictionValidator

[Overview](../README.md) · [Source](../../src/features/prediction/PredictionValidator.ts) · [Tests](../../src/features/prediction/prediction.test.ts)

## Description

Validates property details and HTTPS URLs. `validateInput` returns a typed
prediction input; `validateUrl` returns a normalized URL without trailing
slashes.

## Why

The guided form, chat tool, model configuration, and settings need consistent
validation before they use inputs or network addresses.

## How

Use the exported `validateInput` and `validateUrl` delegates, or instantiate
`PredictionValidator` directly. Property details require an integer year from
1900 through 2100, a five-digit postal code, and a supported housing type.
URLs must use HTTPS and cannot contain credentials, a query, or a fragment.
Invalid values throw an error for the caller to display.

```mermaid
sequenceDiagram
  participant Caller
  participant Validator as PredictionValidator
  Caller->>Validator: validateInput(value) or validateUrl(value)
  Validator->>Validator: Check fields or URL restrictions
  alt Valid
    Validator-->>Caller: Typed input or normalized URL
  else Invalid
    Validator-->>Caller: Throw validation error
  end
```

## See also

- [PredictionClient](PredictionClient.md) — validates requests before sending them.
- [EstimateWorkflow](EstimateWorkflow.md) — validates guided form input.
- [HousingAgent](HousingAgent.md) — validates model tool arguments.
- [ModelConfig](ModelConfig.md) — validates the model URL.
- [SettingsStore](SettingsStore.md) — validates the service URL.
