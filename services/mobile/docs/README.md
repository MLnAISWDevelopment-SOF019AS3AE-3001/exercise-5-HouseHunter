# Mobile architecture and class documentation

The screens remain React functional components. They own presentation, hooks,
local UI state, and thin event/cleanup adapters; the classes below own
non-presentation operations. Dependencies that perform I/O can be passed to
the relevant constructors for isolation in tests. Zustand shares successfully
loaded and saved settings and preferences across screens. Form drafts,
conversations, and other screen-specific UI state remain local.

## Source layout

- `src/app`: Expo Router screens and layout.
- `src/features/chat`, `src/features/estimate`, `src/features/model`,
  `src/features/prediction`, and `src/features/settings`: feature-specific
  classes and related tests.
- `src/shared`: shared error and link classes; `src/components`: shared React
  components and styles; `src/tests`: cross-feature and screen tests.

`src/features/settings/useSettingsState.ts` coordinates reads and writes per
settings key through `SettingsStore`. It publishes successful saves to mounted
screens and serializes overlapping operations; SecureStore remains the sole
persistent storage, including for the course key. Failed operations propagate
to the calling screen.

Each public class is default exported from a PascalCase file named after the
class. The mobile ESLint rule checks class declarations and local exports,
filenames, and whether additional internal classes are used only by the public
class. Run `bun run lint` to check the convention.

## Relationships

```mermaid
classDiagram
  class EstimateWorkflow
  class SettingsWorkflow
  class ChatSession
  class HousingAgent
  class PostalLookupClient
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
  ChatSession ..> ModelStore : locates via dependency
  ChatSession ..> SettingsStore : loads via dependency
  ChatSession ..> HousingAgent : runs turn
  ChatSession ..> FollowupStreamer : streams choices
  ChatSession ..> PredictionClient : requests via dependency
  ChatSession ..> PostalLookupClient : requests via dependency
  ChatSession ..> LlamaLifecycle : stops and releases
  HousingAgent ..> PredictionValidator : checks tool input
  HousingAgent ..> PredictionFormatter : formats result
  PredictionClient ..> PredictionValidator : validates
  SettingsStore ..> PredictionValidator : validates URL
  ModelStore ..> ModelConfig : reads configuration
  ModelConfig ..> PredictionValidator : validates URL
  MarkdownLinkOpener ..> MarkdownLinkValidator : validates
  MarkdownLinkOpener ..> ErrorMessage : reports errors
```

## Class reference

Each page describes the class, why it exists, how it is used, and a
representative sequence.

**Prediction and estimate**

- [PredictionValidator](classes/PredictionValidator.md)
- [PredictionClient](classes/PredictionClient.md)
- [PredictionFormatter](classes/PredictionFormatter.md)
- [EstimateWorkflow](classes/EstimateWorkflow.md)

**Chat and inference**

- [HousingAgent](classes/HousingAgent.md)
- [PostalLookupClient](classes/PostalLookupClient.md)
- [FollowupStreamer](classes/FollowupStreamer.md)
- [ChatSession](classes/ChatSession.md)
- [LlamaLifecycle](classes/LlamaLifecycle.md)

**Model and settings**

- [ModelConfig](classes/ModelConfig.md)
- [ModelStore](classes/ModelStore.md)
- [SettingsStore](classes/SettingsStore.md)
- [SettingsWorkflow](classes/SettingsWorkflow.md)

**Shared utilities**

- [MarkdownLinkValidator](classes/MarkdownLinkValidator.md)
- [MarkdownLinkOpener](classes/MarkdownLinkOpener.md)
- [ErrorMessage](classes/ErrorMessage.md)

Function exports are bound to shared default instances in the corresponding
class files; prediction functions are also available from the prediction
barrel. In particular, model download exclusion is shared even when
additional `ModelStore` instances are constructed. Screen workflows are
instance-scoped and receive their operational dependencies from the screen.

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
