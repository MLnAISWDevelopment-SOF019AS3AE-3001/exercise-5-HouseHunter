# PostalLookupClient

[Overview](../README.md) · [Source](../../src/features/chat/PostalLookupClient.ts) · [Tests](../../src/features/chat/PostalLookupClient.test.ts)

Sends an area name and course key over HTTPS to the MCP service's lookup-only
mobile endpoint. It validates returned postal codes and labels, reports service errors,
and supports cancellation and a request timeout. `ChatSession` supplies the
client to its local `HousingAgent`; no course key is sent to the model.
