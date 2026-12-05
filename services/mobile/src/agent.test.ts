import { describe, expect, test } from "bun:test";
import { agentTurn, ChatMessage } from "./agent";

const messages: ChatMessage[] = [{ role: "user", content: "2025, 00100, Kerrostalo yksiöt" }];
const input = { Vuosi: 2025, Postinumero: "00100", Talotyyppi: "Kerrostalo yksiöt" } as const;
const call = (argumentsValue: string) => ({
  interrupted: false, truncated: false,
  tool_calls: [{ function: { name: "predict_housing_price", arguments: argumentsValue } }],
});

describe("local agent tool", () => {
  test("returns the actual prediction for explicit inputs", async () => {
    const answer = await agentTurn(messages, async () => call(JSON.stringify(input)), async (received) => {
      expect(received).toEqual(input);
      return { ...received, predicted_price_eur_m2: 8123, unit: "EUR/m2" };
    }, new AbortController().signal);
    expect(answer).toContain("8,123 EUR/m²");
  });

  test("does not produce a price when no tool is called", async () => {
    const answer = await agentTurn([{ role: "user", content: "For 2025 in 00100" }], async () => ({ tool_calls: [], interrupted: false, truncated: false }), async () => { throw new Error("unexpected"); }, new AbortController().signal);
    expect(answer).toContain("Please provide: housing type");
    expect(answer).not.toContain("EUR/m²");
  });

  test("rejects hallucinated inputs and malformed tool calls", async () => {
    const run = async () => { throw new Error("prediction must not run"); };
    await expect(agentTurn(messages, async () => call(JSON.stringify({ ...input, Postinumero: "00200" })), run, new AbortController().signal)).rejects.toThrow("explicitly provide");
    await expect(agentTurn(messages, async () => call("not json"), run, new AbortController().signal)).rejects.toThrow("invalid property details");
  });

  test("surfaces prediction errors and cancelled turns", async () => {
    await expect(agentTurn(messages, async () => call(JSON.stringify(input)), async () => { throw new Error("service unavailable"); }, new AbortController().signal)).rejects.toThrow("service unavailable");
    const controller = new AbortController();
    controller.abort();
    await expect(agentTurn(messages, async () => call(JSON.stringify(input)), async () => { throw new Error("unexpected"); }, controller.signal)).rejects.toThrow("cancelled");
  });
});
