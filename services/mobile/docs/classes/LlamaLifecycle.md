# LlamaLifecycle

[Overview](../README.md) · [Source](../../src/features/model/LlamaLifecycle.ts) · [Tests](../../src/features/model/LlamaLifecycle.test.ts)

## Description

Stops an in-flight native completion and releases its model context.

## Why

The native stop operation can be synchronous or asynchronous, and a context
must still be released if stopping fails.

## How

`ChatWorkflow` uses the `stopCompletion(context)` and
`releaseContext(context)` delegates. `stop` awaits the context's
`stopCompletion`; `release` attempts `stop` and calls `release` in a `finally`
block. Failures are propagated. The caller should not reuse the context after
release.

```mermaid
sequenceDiagram
  participant Chat as ChatWorkflow
  participant Lifecycle as LlamaLifecycle
  participant Context as Native context
  Chat->>Lifecycle: release(context)
  Lifecycle->>Context: stopCompletion()
  Context-->>Lifecycle: Completion or error
  Lifecycle->>Context: release() even if stop failed
  Context-->>Lifecycle: Completion or error
  Lifecycle-->>Chat: Completion or error
```

## See also

- [ChatWorkflow](ChatWorkflow.md) — uses lifecycle operations for the model context.
