# SettingsStore

[Overview](../README.md) · [Source](../../src/features/settings/SettingsStore.ts) · [Tests](../../src/features/settings/SettingsStore.test.ts)

## Description

Persists connection settings, the reasoning-height preference, and the
response-guardrail and warning preferences using secure storage.

## Why

The app must retain the service configuration and user preferences across
screen visits and restarts without placing the course key in the app bundle.

## How

Use the exported `loadSettings` and `saveSettings` delegates for the API URL,
course key, and reasoning maximum. The reasoning maximum defaults to 5 lines
and accepts values from 1 through 10. Use `loadResponseGuardrails` / `saveResponseGuardrails` and
`loadGuardrailsWarnings` / `saveGuardrailsWarnings` for the two preferences.
Missing connection settings return empty strings; both preferences default to
enabled. Saving validates the URL and requires a nonblank key. Invalid stored
values and storage errors are surfaced. The constructor accepts a storage
implementation and URL validator for tests.

The shared Zustand settings state wraps these operations for mobile screens,
publishing only successfully persisted changes and serializing operations on
each settings key. It does not add another persistence layer.

```mermaid
sequenceDiagram
  participant Screen
  participant Store as SettingsStore
  participant Validator as PredictionValidator
  participant Secure as Secure storage
  Screen->>Store: saveSettings(settings)
  Store->>Validator: validateUrl(apiUrl)
  Validator-->>Store: Normalized URL
  Store->>Store: Check and trim course key
  Store->>Secure: Store connection settings
  Secure-->>Store: Completion or error
  Store-->>Screen: Saved settings or error
```

## See also

- [PredictionValidator](PredictionValidator.md) — validates the service URL.
- [SettingsWorkflow](SettingsWorkflow.md) — coordinates settings operations.
- [EstimateWorkflow](EstimateWorkflow.md) — loads settings for an estimate.
