# ModelConfig

[Overview](../README.md) · [Source](../../src/features/model/ModelConfig.ts) · [Tests](../../src/features/model/ModelConfig.test.ts)

## Description

Reads and validates the configured model download URL and expected file size.

## Why

The app must know which model it is downloading and how many bytes to expect
before accepting a local file.

## How

`ModelStore` calls the `getModelConfig()` delegate. `get()` reads
`EXPO_PUBLIC_MODEL_URL` and `EXPO_PUBLIC_MODEL_SIZE_BYTES`; `parse(url, size)`
can validate supplied values directly. The URL must pass the HTTPS URL
validation rules, and the size must be a positive safe integer in bytes.
Invalid or missing values throw an error. These Expo public values are bundled
into the app and must not contain secrets.

```mermaid
sequenceDiagram
  participant Store as ModelStore
  participant Config as ModelConfig
  participant Validator as PredictionValidator
  Store->>Config: get()
  Config->>Config: Read public URL and size
  Config->>Validator: validateUrl(url)
  Validator-->>Config: Normalized URL
  Config->>Config: Validate byte count
  Config-->>Store: URL and size or error
```

## See also

- [ModelStore](ModelStore.md) — reads configuration when managing the model.
- [PredictionValidator](PredictionValidator.md) — validates the configured HTTPS URL.
