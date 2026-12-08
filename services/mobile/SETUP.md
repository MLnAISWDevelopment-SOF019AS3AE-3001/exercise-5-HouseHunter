# HEL Housing Hunter mobile

The iOS-first Expo development build provides a guided price estimate and a
local chat agent. Chat inference runs on the device; both paths call the
existing FastAPI `/predict` endpoint over HTTPS. Chat also uses the protected
postal lookup endpoint on the MCP service, which calls FastAPI.
Android is not validated yet.

## Run on iOS

Install Bun, a compatible Node.js version, Xcode, the iOS simulator and
CocoaPods. From this directory:

```sh
cp .env.example .env
bun install
bun run ios
```

The `.env` file configures `EXPO_PUBLIC_MODEL_URL` and
`EXPO_PUBLIC_MODEL_SIZE_BYTES` for the whole app. Set both to the URL and
exact file size of the intended publicly downloadable tool-capable GGUF
model before building. Missing or invalid values are reported in the app.
These variables are embedded in the app bundle and are **public**, so never
put credentials or other secrets in them. Restart Metro and reload the app
after changing them; create a new production bundle for a release.

In another terminal, if Metro is not already running:

```sh
bun run start
```

The app requires a native development build; it cannot run in Expo Go because
`llama.rn` contains native code. Bun's `trustedDependencies` runs the
`llama.rn` native artifact installer. The pinned inference package is a
release candidate; verify compatibility when upgrading Expo or the model.
Rebuild the development app after adding or updating the native Markdown
renderer; a Metro reload alone cannot install native modules. An older build
shows assistant messages as plain text and displays a rebuild warning.

## Configure and use

1. In Settings, enter the HTTPS **base URL** of a trusted deployed prediction
   service, without `/predict`, and the course key. Save the settings. The key
   is stored in iOS Keychain, not in the app bundle. For area lookup, also
   enter the HTTPS base URL of the trusted MCP postal route. A shared key is accessible
   to an authorized app user and is not per-user authentication. The server
   must have `COURSE_KEY` configured to enforce its key check.
2. The guided form works without an LLM download. Enter a year, five-digit
   postal code and one of the four housing types to request an estimate.
3. For local chat, download the project-configured model in Settings. The example is
   [Google Gemma 4 E2B Q4 GGUF](https://huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf),
   an ungated approximately 3.35 GB file. Review its model card and license,
   download on Wi-Fi, and allow additional disk space and memory for inference.
   The simulator and some devices may not have sufficient resources.
4. The model URL cannot be changed in the app. Project maintainers can change
   the environment configuration and rebuild; alternate models are not
   guaranteed to work. The app recognizes a previously downloaded model only
   when its source URL and size match the configured values. Downloading
   replaces the old model; use Remove to reclaim its storage. The file's size
   is checked, but its contents are not cryptographically verified, so configure
   a trusted source.
5. In chat, provide the year, postal code or Helsinki area name, and exact
   displayed Finnish housing type. Area lookup searches the shipped Helsinki
   labels case-insensitively and returns all substring matches. A single
   match can supply the postal code; if several match, select a code from
   the displayed choices. No match means no code is inferred. Lookup requires
   the online service and the housing prediction tool to be enabled in
   Settings. Response guardrails are on by default: system prompts guide responses,
   and a prediction is requested only when its inputs are explicit or the
   postal code is backed by a unique lookup result. If
   an attempted tool call uses missing or unconfirmed inputs, the local agent
   asks a follow-up instead of requesting a prediction. These prompts are soft
   instructions, not output filters; model-generated follow-ups may still
   contain invented facts or prices. Only actual prediction results from the
   API are verified. The model's reasoning streams separately in a collapsible
   section and is always unverified, even with response guardrails on.
   Reasoning is not an API prediction. In Settings, uncheck
   **Response guardrails** to stream the model's unverified text and compare its replies.
   In that mode the model may invent prices or facts; do not treat its answers
   as verified estimates. The choice is saved immediately and applies to all
   chats, including after restarting the app. Warning banners are shown by
   default; dismiss one to hide them, or use **Show guardrails warnings** in
   Settings to show them again. This preference is saved immediately and
   persists across app restarts. Warning icons remain visible even when banners
   are hidden; tap an icon for details about unverified reasoning or responses
   generated with guardrails off.
   In both modes the app validates tool arguments against the conversation and
   displays the actual API result when a tool call succeeds. Authentication,
   input validation and API error handling are not disabled by the checkbox.
   Reasoning is shown only when the model produces it, and, like the rest of
   the conversation, is kept in memory only for the current screen session.
   Assistant responses and reasoning support Markdown, including during
   streaming. External links require confirmation, and generated remote
   images are not loaded automatically. Syntax highlighting and LaTeX math
   rendering are disabled; code remains visible as plain code.

The model was trained using 2015–2025 Helsinki data. The API does not reject
unknown postal codes or out-of-training years; results in those cases may be
unreliable. Estimates are EUR/m², not total prices or property valuations.
Availability of the remote service and network is required for every estimate.

## Checks

```sh
bun run test
bun run typecheck
bun run lint
bun expo install --check
```

The test command isolates files so screen mocks do not leak into service tests.
Screen tests use mocked native components and do not replace device testing.

See [class architecture and verification](docs/README.md) for the mobile
service classes, diagrams, and native smoke-test checklist.
