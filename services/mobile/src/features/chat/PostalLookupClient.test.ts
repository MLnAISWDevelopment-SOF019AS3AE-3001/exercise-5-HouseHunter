import { expect, test } from "bun:test";
import PostalLookupClient from "./PostalLookupClient";

const connection = { url: "https://housing.example", courseKey: "test-key" };

test("sends a lookup to the authenticated MCP service", async () => {
  const client = new PostalLookupClient(async (url, init) => {
    expect(url).toBe("https://housing.example/mobile/postal-codes/lookup");
    expect(init?.headers).toEqual({ "Content-Type": "application/json", "X-Course-Key": "test-key" });
    expect(JSON.parse(String(init?.body))).toEqual({ area: "Kallio" });
    return Response.json({ matches: [{ postal_code: "00530", label: "00530  Kallio (Helsinki)" }] });
  });
  expect(await client.lookup(connection, " Kallio ")).toEqual([{ postal_code: "00530", label: "00530  Kallio (Helsinki)" }]);
});

test("rejects malformed or unavailable lookup results", async () => {
  const invalid = new PostalLookupClient(async () => Response.json({ matches: [{ postal_code: 530, label: "Kallio" }] }));
  await expect(invalid.lookup(connection, "Kallio")).rejects.toThrow("invalid response");
  const unavailable = new PostalLookupClient(async () => new Response("", { status: 503 }));
  await expect(unavailable.lookup(connection, "Kallio")).rejects.toThrow("HTTP 503");
  await expect(unavailable.lookup({ ...connection, url: "" }, "Kallio")).rejects.toThrow("MCP lookup URL");
});

test("reports a cancelled lookup", async () => {
  const controller = new AbortController();
  controller.abort();
  const client = new PostalLookupClient(async (_url, init) => {
    expect(init?.signal?.aborted).toBe(true);
    throw new Error("aborted");
  });
  await expect(client.lookup(connection, "Kallio", controller.signal)).rejects.toThrow("Request cancelled.");
});
