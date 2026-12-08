# PredictionFormatter

[Overview](../README.md) · [Source](../../src/features/prediction/PredictionFormatter.ts) · [Tests](../../src/features/prediction/prediction.test.ts)

## Description

Formats a `Prediction` as an estimate in EUR/m² with its postal code, year,
housing type, and a reminder that it is not a total property price.

## Why

The estimate screen and chat should present the same units and caveat without
duplicating display formatting.

## How

Call `formatPrediction(prediction)` or `new PredictionFormatter().format(prediction)`.
The method returns a string; it does not fetch or validate the prediction.
The price is formatted using the `en-GB` locale with at most two decimal places.

```mermaid
sequenceDiagram
  participant Caller
  participant Formatter as PredictionFormatter
  Caller->>Formatter: format(prediction)
  Formatter->>Formatter: Format price, details, and caveat
  Formatter-->>Caller: Display string
```

## See also

- [HousingAgent](HousingAgent.md) — formats an API prediction for chat.
