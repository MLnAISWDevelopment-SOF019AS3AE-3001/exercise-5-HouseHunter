# ErrorMessage

[Overview](../README.md) · [Source](../../src/shared/ErrorMessage.ts) · [Tests](../../src/shared/ErrorMessage.test.ts)

## Description

Converts an unknown caught value to a user-facing error message.

## Why

Screen and link-opening error handlers need a consistent message even when
the thrown value is not an `Error`.

## How

Call the `messageOf(error)` delegate or `new ErrorMessage().from(error)`.
For an `Error`, the method returns its message; otherwise it returns the
existing generic retry message. It does not log or display the message:
callers are responsible for presenting it.

```mermaid
sequenceDiagram
  participant Caller
  participant Formatter as ErrorMessage
  Caller->>Formatter: from(caught value)
  alt Value is an Error
    Formatter-->>Caller: Error message
  else Other value
    Formatter-->>Caller: Generic retry message
  end
  Caller->>Caller: Display or report message
```

## See also

- [MarkdownLinkOpener](MarkdownLinkOpener.md) — formats link-opening errors for display.
