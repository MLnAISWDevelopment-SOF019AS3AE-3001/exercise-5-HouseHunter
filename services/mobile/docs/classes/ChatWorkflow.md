# ChatWorkflow

[Overview](../README.md) · [Source](../../src/features/chat/ChatWorkflow.ts) · [Tests](../../src/features/chat/ChatWorkflow.test.ts)

## Description

Coordinates local model initialization, agent turns, prediction requests,
streaming callbacks, and native context lifecycle.

## Why

Chat needs to reuse a model context and release it safely while keeping
inference orchestration separate from screen state and rendering.

## How

The [chat screen](../../src/app/chat.tsx) constructs `ChatWorkflow` with model
lookup and initialization functions. It calls `run(messages, settings,
guardrails, signal, isActive, onText, onReasoning)` for a turn, `stop()` on
cancellation, and `release()` during cleanup. The screen serializes turns and
aborts on unmount. If cancellation or deactivation occurs during
initialization, the newly created context is released before the turn rejects.
The workflow forwards errors to the screen.

```mermaid
sequenceDiagram
  participant Screen
  participant Chat as ChatWorkflow
  participant Store as ModelStore
  participant Context as Native context
  participant Agent as HousingAgent
  Screen->>Chat: run(messages, settings, signal, callbacks)
  Chat->>Store: Find configured model
  Store-->>Chat: Model path
  opt No existing context
    Chat->>Context: Initialize model
    Context-->>Chat: Context
  end
  Chat->>Agent: Run turn with completion and prediction callbacks
  Agent-->>Chat: Answer or error
  Chat-->>Screen: Answer or error
  Screen->>Chat: release() on cleanup
  Chat->>Context: Stop completion and release
```

## See also

- [ModelStore](ModelStore.md) — locates the configured model.
- [HousingAgent](HousingAgent.md) — processes each chat turn.
- [FollowupStreamer](FollowupStreamer.md) — streams guarded follow-ups.
- [PredictionClient](PredictionClient.md) — requests estimates.
- [LlamaLifecycle](LlamaLifecycle.md) — stops and releases the context.
