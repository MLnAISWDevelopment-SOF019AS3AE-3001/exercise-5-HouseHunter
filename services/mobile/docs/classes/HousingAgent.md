# HousingAgent

[Overview](../README.md) · [Source](../../src/features/chat/HousingAgent.ts) · [Tests](../../src/features/chat/HousingAgent.test.ts)

## Description

Runs one local-model chat turn and either returns model text, requests a
constrained follow-up, or obtains and formats a prediction.

## Why

The assistant must not treat a model-invented price as an API estimate or
silently accept tool arguments that the user did not explicitly supply.

## How

`ChatWorkflow` calls the `agentTurn` delegate with conversation messages,
completion and prediction functions, an abort signal, a follow-up streamer,
and text/reasoning callbacks. `turn` passes the last 12 messages to the
model. With guardrails on and no tool call, it requests a response from an
allowed choice list; with guardrails off, it returns nonempty model text.
For a tool call, it accepts exactly one supported action, validates its JSON
arguments, checks the values against user messages, and formats the actual
prediction. Invalid, interrupted, truncated, and cancelled turns reject.
Reasoning remains unverified in either mode.

```mermaid
sequenceDiagram
  participant Workflow as ChatWorkflow
  participant Agent as HousingAgent
  participant Model as Model completion
  participant Followup as FollowupStreamer
  participant API as PredictionClient
  Workflow->>Agent: turn(messages, callbacks, signal, guardrails)
  Agent->>Model: Complete recent messages
  Model-->>Agent: Completion and optional tool call
  alt Valid prediction tool call
    Agent->>Agent: Validate arguments against user messages
    Agent->>API: Request prediction
    API-->>Agent: Prediction
    Agent-->>Workflow: Formatted prediction
  else No tool call and guardrails on
    Agent->>Followup: Stream an allowed choice
    Followup-->>Agent: Follow-up
    Agent-->>Workflow: Follow-up
  else No tool call and guardrails off
    Agent-->>Workflow: Nonempty model text
  end
```

## See also

- [ChatWorkflow](ChatWorkflow.md) — invokes the agent for a chat turn.
- [FollowupStreamer](FollowupStreamer.md) — streams allowed follow-ups.
- [PredictionClient](PredictionClient.md) — provides predictions through a callback.
- [PredictionValidator](PredictionValidator.md) — validates tool arguments.
- [PredictionFormatter](PredictionFormatter.md) — formats the resulting prediction.
