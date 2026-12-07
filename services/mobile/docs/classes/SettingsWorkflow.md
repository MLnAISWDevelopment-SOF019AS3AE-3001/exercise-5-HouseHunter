# SettingsWorkflow

[Overview](../README.md) · [Source](../../src/features/settings/SettingsWorkflow.ts) · [Tests](../../src/tests/screen-workflows.test.ts)

## Description

Coordinates settings loading, saving, model downloading, and model removal for
the settings screen.

## Why

These operations have ordering requirements, particularly saving connection
settings before beginning a download, but should remain independent of React
state and controls.

## How

The [settings screen](../../src/app/settings.tsx) injects `load`, `save`,
`findModel`, `download`, and `remove` operations. `loadWithModel(onSettings)`
publishes loaded settings before looking up the model. `saveSettings` and
`removeModel` delegate to their respective operations.
`downloadModel(settings, onSaved, onProgress)` saves first, calls `onSaved`,
then downloads with progress reporting. Errors propagate to the screen;
preference toggles use the shared Zustand settings state and `SettingsStore`.

```mermaid
sequenceDiagram
  participant Screen
  participant Workflow as SettingsWorkflow
  participant Settings as SettingsStore
  participant Model as ModelStore
  Screen->>Workflow: downloadModel(settings, callbacks)
  Workflow->>Settings: saveSettings(settings)
  Settings-->>Workflow: Saved settings
  Workflow-->>Screen: onSaved(settings)
  Workflow->>Model: downloadModel(onProgress)
  Model-->>Screen: Progress callback
  Model-->>Workflow: Completion or error
  Workflow-->>Screen: Completion or error
```

## See also

- [SettingsStore](SettingsStore.md) — loads and saves connection settings.
- [ModelStore](ModelStore.md) — finds, downloads, and removes the model.
