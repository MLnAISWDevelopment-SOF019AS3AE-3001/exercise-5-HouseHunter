# MarkdownLinkOpener

[Overview](../README.md) · [Source](../../src/shared/MarkdownLinkOpener.ts) · [Tests](../../src/shared/markdown-link.test.ts)

## Description

Validates a Markdown link, asks for confirmation, and opens it after the user
confirms.

## Why

Assistant-generated links are external and untrusted, so opening them should
require an explicit user decision and report failures.

## How

The [chat screen](../../src/app/chat.tsx) constructs the class with
`confirm(url, open)`, `openUrl(url)`, and `showError(message)` callbacks.
Call `open(value)` when a Markdown link is pressed. Invalid links are reported
without requesting confirmation. The confirmation callback decides whether
to invoke `open`; rejected opening promises are reported through `showError`.

```mermaid
sequenceDiagram
  participant Screen as Chat screen
  participant Opener as MarkdownLinkOpener
  participant Validator as MarkdownLinkValidator
  participant User
  participant Browser as URL opener
  Screen->>Opener: open(link)
  Opener->>Validator: Validate link
  alt Invalid link
    Validator-->>Opener: Validation error
    Opener-->>Screen: showError(message)
  else Valid link
    Validator-->>Opener: Normalized URL
    Opener->>User: Confirm external URL
    alt User confirms
      User->>Opener: Invoke open callback
      Opener->>Browser: openUrl(url)
      Browser-->>Opener: Completion or error
    else User cancels
      User-->>Opener: No open callback
    end
  end
```

## See also

- [MarkdownLinkValidator](MarkdownLinkValidator.md) — validates the selected link.
- [ErrorMessage](ErrorMessage.md) — formats validation and opening errors.
