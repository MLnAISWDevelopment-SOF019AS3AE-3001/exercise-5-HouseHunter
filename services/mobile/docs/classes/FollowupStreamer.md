# FollowupStreamer

[Overview](../README.md) · [Source](../../src/features/chat/FollowupStreamer.ts) · [Tests](../../src/features/chat/FollowupStreamer.test.ts)

## Description

Streams a model-generated follow-up constrained to a supplied list of
allowed responses.

## Why

Guarded chat can offer a natural follow-up without publishing arbitrary
model-generated text or an invented price.

## How

`ChatWorkflow` passes the `streamFollowup` delegate to `HousingAgent`. Call
`stream(messages, choices, generate, onText, signal)` with a generator that
accepts a prompt, grammar, and token callback. The class publishes only
prefixes of allowed choices and returns the completed choice. It rejects
invalid, truncated, interrupted, or cancelled output and ignores tokens after
a completed generation or cancellation.

```mermaid
sequenceDiagram
  participant Agent as HousingAgent
  participant Streamer as FollowupStreamer
  participant Generator as Model generator
  participant Screen
  Agent->>Streamer: stream(messages, choices, callbacks, signal)
  Streamer->>Generator: Generate using choice grammar
  loop Each accepted token
    Generator-->>Streamer: Token
    Streamer->>Streamer: Check allowed prefix
    Streamer-->>Screen: onText(current prefix)
  end
  Generator-->>Streamer: Final completion
  Streamer-->>Agent: Allowed choice or error
```

## See also

- [HousingAgent](HousingAgent.md) — requests guarded follow-ups.
- [ChatWorkflow](ChatWorkflow.md) — connects the streamer to the model.
