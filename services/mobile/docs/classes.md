# Mobile classes

The screens remain React functional components. They own presentation, hooks,
local UI state, and thin event/cleanup adapters; the classes below own
non-presentation operations. Dependencies that perform I/O can be passed to
the relevant constructors for isolation in tests. No shared UI state is needed,
so the app continues to use React state rather than a state-management package.

## Source layout

- `src/app`: Expo Router screens and layout.
- `src/chat`, `src/estimate`, `src/model`, `src/prediction`, and
  `src/settings`: feature-specific classes and related tests.
- `src/shared`: shared error and link classes; `src/components`: shared React
  components and styles; `src/tests`: cross-feature and screen tests.

Each public class is default exported from a PascalCase file named after the
class. The mobile ESLint rule checks class declarations and local exports,
filenames, and whether additional internal classes are used only by the public
class. Run `bun run lint` to check the convention.

## Relationships

```mermaid
classDiagram
  class EstimateWorkflow
  class SettingsWorkflow
  class ChatWorkflow
  class HousingAgent
  class FollowupStreamer
  class LlamaLifecycle
  class PredictionValidator
  class PredictionClient
  class PredictionFormatter
  class SettingsStore
  class ModelStore
  class ModelConfig
  class MarkdownLinkValidator
  class MarkdownLinkOpener
  class ErrorMessage

  EstimateWorkflow ..> PredictionValidator : validates
  EstimateWorkflow ..> SettingsStore : loads via dependency
  EstimateWorkflow ..> PredictionClient : requests via dependency
  SettingsWorkflow ..> SettingsStore : persists via dependency
  SettingsWorkflow ..> ModelStore : manages via dependency
  ChatWorkflow ..> ModelStore : locates via dependency
  ChatWorkflow ..> HousingAgent : runs turn
  ChatWorkflow ..> FollowupStreamer : streams choices
  ChatWorkflow ..> PredictionClient : requests
  ChatWorkflow ..> LlamaLifecycle : stops and releases
  HousingAgent ..> PredictionValidator : checks tool input
  HousingAgent ..> PredictionFormatter : formats result
  PredictionClient ..> PredictionValidator : validates
  SettingsStore ..> PredictionValidator : validates URL
  ModelStore ..> ModelConfig : reads configuration
  ModelConfig ..> PredictionValidator : validates URL
  MarkdownLinkOpener ..> MarkdownLinkValidator : validates
  MarkdownLinkOpener ..> ErrorMessage : reports errors
```

## Classes and contracts

| Class (source) | Public methods and responsibility | Dependencies and failure behavior |
| --- | --- | --- |
| `PredictionValidator` ([PredictionValidator.ts](../src/prediction/PredictionValidator.ts)) | `validateInput`, `validateUrl`: validate property details and HTTPS base URLs. | Uses the supported housing types; throws on invalid input. |
| `PredictionClient` ([PredictionClient.ts](../src/prediction/PredictionClient.ts)) | `predict`: validate a request, call `/predict`, and verify the response. | Uses the validator and an injectable fetch function. Rejects invalid responses, HTTP errors, cancellation, and the 30-second timeout. |
| `PredictionFormatter` ([PredictionFormatter.ts](../src/prediction/PredictionFormatter.ts)) | `format`: present a prediction in EUR/m² with its input details. | Uses locale formatting; does not perform I/O. |
| `SettingsStore` ([SettingsStore.ts](../src/settings/SettingsStore.ts)) | `loadSettings`, `saveSettings`, `loadResponseGuardrails`, `saveResponseGuardrails`, `loadGuardrailsWarnings`, `saveGuardrailsWarnings`: persist connection and preference values. | Uses injectable secure storage and URL validation. Missing preferences default to enabled; invalid values and storage errors are surfaced. |
| `ModelConfig` ([ModelConfig.ts](../src/model/ModelConfig.ts)) | `parse`, `get`: validate the model URL and exact byte count; `get` reads the current Expo public environment values. | Uses HTTPS URL validation; throws on missing or invalid configuration. |
| `ModelStore` ([ModelStore.ts](../src/model/ModelStore.ts)) | `getModelPath`, `downloadModel`, `deleteModel`: identify, download, and remove the configured model. | Uses injectable file system, secure storage, and configuration. Downloads are mutually exclusive across instances; invalid or incomplete downloads fail and partial files are cleaned up. |
| `HousingAgent` ([HousingAgent.ts](../src/chat/HousingAgent.ts)) | `turn`: execute one model turn, validate tool calls against user messages, and return a prediction or guarded follow-up. | Receives completion, prediction, follow-up, and update callbacks. Rejects unsupported or invalid calls, interruptions, truncation, and cancellation. |
| `FollowupStreamer` ([FollowupStreamer.ts](../src/chat/FollowupStreamer.ts)) | `stream`: constrain generated follow-up text to the allowed choices and publish valid prefixes. | Receives a generator and abort signal; invalid, interrupted, truncated, or cancelled output is rejected. |
| `LlamaLifecycle` ([LlamaLifecycle.ts](../src/model/LlamaLifecycle.ts)) | `stop`, `release`: stop completion and release a native context. | Accepts a minimal context. `release` attempts release even if stopping fails and surfaces failures. |
| `MarkdownLinkValidator` ([MarkdownLinkValidator.ts](../src/shared/MarkdownLinkValidator.ts)) | `validate`: normalize HTTP(S) links and reject credentials or non-web URLs. | Uses the platform URL parser; throws on invalid input. |
| `MarkdownLinkOpener` ([MarkdownLinkOpener.ts](../src/shared/MarkdownLinkOpener.ts)) | `open`: validate a link, request confirmation, then open it. | Receives confirmation, opening, and error-reporting callbacks; invalid links and opening failures are reported. |
| `ErrorMessage` ([ErrorMessage.ts](../src/shared/ErrorMessage.ts)) | `from`: turn an unknown failure into the existing user-facing message. | Uses the error message when available, otherwise the existing generic message. |
| `EstimateWorkflow` ([EstimateWorkflow.ts](../src/estimate/EstimateWorkflow.ts)) | `submit`: normalize and validate form values, load connection settings, then request an estimate. | Receives settings and request operations and forwards the abort signal. Validation or request failures propagate to the screen. |
| `SettingsWorkflow` ([SettingsWorkflow.ts](../src/settings/SettingsWorkflow.ts)) | `loadWithModel`, `saveSettings`, `downloadModel`, `removeModel`: coordinate connection settings and model management. | Receives storage and model operations. Saves before downloading and propagates failures; the screen owns progress and preference state. |
| `ChatWorkflow` ([ChatWorkflow.ts](../src/chat/ChatWorkflow.ts)) | `run`, `stop`, `release`: load and reuse a model context, run agent turns, and manage its native lifecycle. | Receives model lookup and context initialization; uses the agent, prediction, and follow-up services. Releases a context initialized after cancellation. The screen serializes turns and aborts on unmount. |

Function exports are bound to shared default instances in the corresponding
class files; prediction functions are also available from the prediction
barrel. In particular, model download exclusion is shared even when
additional `ModelStore` instances are constructed. Screen workflows are
instance-scoped and receive their operational dependencies from the screen.

## Chat workflow

```mermaid
sequenceDiagram
  participant Screen
  participant Chat as ChatWorkflow
  participant Model as ModelStore
  participant Agent as HousingAgent
  participant API as PredictionClient
  Screen->>Screen: Load settings and guardrail preference
  Screen->>Chat: run(messages, settings, signal, callbacks)
  Chat->>Model: Find configured model
  Chat->>Chat: Initialize or reuse native context
  Chat->>Agent: Complete turn
  alt Valid prediction tool call
    Agent->>API: Request validated estimate
    API-->>Agent: Validated prediction
    Agent-->>Chat: Formatted prediction
  else Guarded follow-up
    Agent->>Chat: Stream an allowed choice
    Chat-->>Agent: Constrained follow-up
  end
  Chat-->>Screen: Answer and streaming updates
  Screen->>Chat: Abort and release on unmount
```

## Verification

Run the automated checks from `services/mobile`:

```sh
bun run test
bun run typecheck
bun run lint
bun expo install --check
```

For native integration, build the iOS development app and reload it with Metro.
Using synthetic settings and a trusted test service, check the guided estimate,
invalid input and cancellation; save and reload settings and warning
preferences; download and remove the configured model; and test guarded and
unguarded chat, streaming, cancellation, navigation away during initialization,
and external-link confirmation. These manual checks require a configured
service and a compatible model and device; unit tests do not replace them.
