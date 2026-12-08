# ChatSession

[Overview](../README.md) · [Source](../../src/features/chat/ChatSession.ts) · [Tests](../../src/features/chat/ChatSession.test.ts)

## Description

Owns an in-memory conversation and coordinates agent turns, streaming,
prediction requests, and the native model context lifecycle.

## Why

Chat needs a single source of truth for conversation state, model reuse, and
safe cleanup, separate from screen rendering.

## How

The [chat screen](../../src/app/chat.tsx) injects model, settings, prediction,
and postal lookup dependencies and subscribes to snapshots with
`useSyncExternalStore`. It calls
`send(text)`, `cancel()`, and `release()` on cleanup. The session serializes
turns, loads a settings and guardrails snapshot for each turn, retains user
messages on errors, and publishes partial text and reasoning as available.
The screen subscribes to shared Zustand settings for current preferences;
updates do not change the snapshot of an in-flight turn.
Guarded follow-ups stream only allowed prefixes. The busy indicator remains
visible while waiting for a prediction; the verified API result appears at
once. Cancellation or deactivation during initialization releases the newly
created context. Errors are exposed in the snapshot.

```mermaid
sequenceDiagram
  participant Screen
  participant Chat as ChatSession
  participant Store as ModelStore
  participant Context as Native context
  participant Agent as HousingAgent
  Screen->>Chat: send(text)
  Chat-->>Screen: Publish busy state and user message
  Chat->>Store: Find configured model
  Store-->>Chat: Model path
  opt No existing context
    Chat->>Context: Initialize model
    Context-->>Chat: Context
  end
  Chat->>Agent: Run turn with completion and prediction callbacks
  Agent-->>Chat: Streaming updates, answer or error
  Chat-->>Screen: Publish snapshots
  Screen->>Chat: release() on cleanup
  Chat->>Context: Stop completion and release
```

## See also

- [ModelStore](ModelStore.md) — locates the configured model.
- [HousingAgent](HousingAgent.md) — processes each chat turn.
- [FollowupStreamer](FollowupStreamer.md) — streams guarded follow-ups.
- [PredictionClient](PredictionClient.md) — requests estimates.
- [PostalLookupClient](PostalLookupClient.md) — requests MCP-backed postal lookups.
- [LlamaLifecycle](LlamaLifecycle.md) — stops and releases the context.
