# ModelStore

[Overview](../README.md) · [Source](../../src/features/model/ModelStore.ts) · [Tests](../../src/features/model/ModelStore.test.ts)

## Description

Finds, downloads, and removes the configured on-device model file.

## Why

Local chat needs a model whose recorded source and file size match the
project configuration. Downloading also needs progress reporting and
protection against concurrent downloads or deletion.

## How

Use the shared `getModelPath()`, `downloadModel(onProgress)`, and
`deleteModel()` delegates. `getModelPath` returns a URI only when the stored
source and file size match. Downloads clear the old source and file, write a
partial file, check HTTP status and size, move the file into place, and record
the source. Progress is a fraction or `null` when the expected size is
unknown. A lock shared across instances prevents overlapping downloads and
deletion during a download. Failures reject and trigger partial-file cleanup.
The size is checked, but the file is not cryptographically verified.

The constructor accepts file-system, secure-storage, and configuration
dependencies for testing; defaults use Expo modules and `ModelConfig`.

```mermaid
sequenceDiagram
  participant Screen as Settings screen
  participant Store as ModelStore
  participant Config as ModelConfig
  participant Files as File system
  participant Secure as Secure storage
  Screen->>Store: downloadModel(onProgress)
  Store->>Config: Read configured URL and size
  Config-->>Store: URL and size
  Store->>Secure: Remove saved source
  Store->>Files: Remove old files and download partial
  Files-->>Store: Download progress
  Store-->>Screen: onProgress(progress)
  Files-->>Store: Download result and file info
  Store->>Store: Check status and expected size
  Store->>Files: Move partial file to model path
  Store->>Secure: Save configured source
  Store-->>Screen: Completion or error
```

## See also

- [ModelConfig](ModelConfig.md) — supplies the configured source and size.
- [SettingsWorkflow](SettingsWorkflow.md) — coordinates downloads and removal.
- [ChatWorkflow](ChatWorkflow.md) — looks up the model before chat.
