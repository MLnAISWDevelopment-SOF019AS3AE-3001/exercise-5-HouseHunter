import { afterEach, describe, expect, test } from "bun:test";
import { predict, validateInput, validateUrl } from "./index";
import PredictionClient from "./PredictionClient";
import PredictionFormatter from "./PredictionFormatter";
import PredictionValidator from "./PredictionValidator";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });
function mockFetch(fn: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) {
  globalThis.fetch = Object.assign(fn, { preconnect: originalFetch.preconnect });
}
const input = { Vuosi: 2025, Postinumero: "00100", Talotyyppi: "Kerrostalo yksiöt" } as const;
const connection = { url: "https://housing.example", courseKey: "synthetic-key" };

describe("prediction", () => {
  test("preserves postal code and sends the API contract", async () => {
    let request: RequestInit | undefined;
    let url = "";
    mockFetch(async (path, init) => {
      url = String(path);
      request = init;
      return Response.json({ ...input, Postinumero: "00100  Helsinki", predicted_price_eur_m2: 8123.46, unit: "EUR/m2" });
    });
    const result = await new PredictionClient().predict(connection, input);
    expect(url).toBe("https://housing.example/predict");
    expect(request?.headers).toEqual({ "Content-Type": "application/json", "X-Course-Key": "synthetic-key" });
    expect(JSON.parse(String(request?.body))).toEqual(input);
    expect(result.predicted_price_eur_m2).toBe(8123.46);
    expect(result.Postinumero).toBe("00100");
  });

  test("rejects malformed inputs and insecure URLs", () => {
    expect(() => new PredictionValidator().validateInput({ ...input, Postinumero: "100" })).toThrow();
    expect(() => validateInput({ ...input, Vuosi: 2025.5 })).toThrow();
    expect(() => validateInput({ ...input, Talotyyppi: "Other" })).toThrow();
    expect(() => validateUrl("http://housing.example")).toThrow();
    expect(() => validateUrl("https://user:secret@housing.example")).toThrow();
  });

  test("formats the service result with the unit and property details", () => {
    expect(new PredictionFormatter().format({ ...input, predicted_price_eur_m2: 8123.46, unit: "EUR/m2" }))
      .toContain("8,123.46 EUR/m²\n00100 · 2025 · Kerrostalo yksiöt");
  });

  test("accepts an injected transport and propagates network errors", async () => {
    const client = new PredictionClient(async () => { throw new Error("offline"); });
    await expect(client.predict(connection, input)).rejects.toThrow("offline");
  });

  test("surfaces authentication and invalid response errors", async () => {
    mockFetch(async () => new Response(null, { status: 401 }));
    await expect(predict(connection, input)).rejects.toThrow("course key");
    mockFetch(async () => Response.json({ ...input, predicted_price_eur_m2: "8123", unit: "EUR/m2" }));
    await expect(predict(connection, input)).rejects.toThrow("invalid response");
  });

  test("reports cancellation rather than a prediction", async () => {
    const controller = new AbortController();
    controller.abort();
    mockFetch(async (_path, init) => {
      if (init?.signal?.aborted) throw new Error("aborted");
      throw new Error("unexpected");
    });
    await expect(predict(connection, input, controller.signal)).rejects.toThrow("cancelled");
  });
});
