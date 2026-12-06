# MarkdownLinkValidator

[Overview](../README.md) · [Source](../../src/shared/MarkdownLinkValidator.ts) · [Tests](../../src/shared/markdown-link.test.ts)

## Description

Validates and normalizes a URL selected from generated Markdown.

## Why

Model-generated links must not open arbitrary URL schemes or URLs containing
embedded credentials.

## How

`MarkdownLinkOpener` uses the `validateMarkdownLink(value)` delegate.
`validate(value)` returns the normalized URL if it uses HTTP or HTTPS and has
no username or password. Unlike prediction service URLs, web links may include
paths, queries, and fragments. Malformed or disallowed URLs throw an error.

```mermaid
sequenceDiagram
  participant Opener as MarkdownLinkOpener
  participant Validator as MarkdownLinkValidator
  Opener->>Validator: validate(link)
  Validator->>Validator: Parse URL and check scheme and credentials
  alt Allowed
    Validator-->>Opener: Normalized URL
  else Invalid or disallowed
    Validator-->>Opener: Validation error
  end
```

## See also

- [MarkdownLinkOpener](MarkdownLinkOpener.md) — validates links before requesting confirmation.
