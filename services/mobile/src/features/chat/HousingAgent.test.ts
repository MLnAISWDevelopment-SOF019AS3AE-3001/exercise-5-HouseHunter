import { describe, expect, test } from "bun:test";
import HousingAgent, { agentTurn, ChatMessage, StreamFollowup } from "./HousingAgent";

const messages: ChatMessage[] = [{ role: "user", content: "2025, 00100, Kerrostalo yksiöt" }];
const input = { Vuosi: 2025, Postinumero: "00100", Talotyyppi: "Kerrostalo yksiöt" } as const;
const call = (argumentsValue: string) => ({
  interrupted: false, truncated: false,
  tool_calls: [{ function: { name: "predict_housing_price", arguments: argumentsValue } }],
});
const followup: StreamFollowup = async (_messages, choices, onText) => {
  onText(choices[0]);
  return choices[0];
};
const ignoreText = () => {};

describe("local agent tool", () => {
  test("returns the actual prediction for explicit inputs", async () => {
    const answer = await new HousingAgent().turn(messages, async () => call(JSON.stringify(input)), async (received) => {
      expect(received).toEqual(input);
      return { ...received, predicted_price_eur_m2: 8123, unit: "EUR/m2" };
    }, new AbortController().signal, followup, ignoreText);
    expect(answer).toContain("8,123 EUR/m²");
  });

  test("does not produce a price when no tool is called", async () => {
    const answer = await agentTurn([{ role: "user", content: "For 2025 in 00100" }], async () => ({ tool_calls: [], interrupted: false, truncated: false }), async () => { throw new Error("unexpected"); }, new AbortController().signal, followup, ignoreText);
    expect(answer).toContain("Please provide: housing type");
    expect(answer).not.toContain("EUR/m²");
  });

  test("asks a system-prompt follow-up when tool inputs are not grounded", async () => {
    let completions = 0;
    let systemPrompt = "";
    const answer = await agentTurn(messages, async (_history, _onContent, _onReasoning, options) => {
      completions++;
      if (completions === 1) return call(JSON.stringify({ ...input, Postinumero: "00200" }));
      systemPrompt = options?.systemPrompt ?? "";
      expect(options?.allowTools).toBe(false);
      return { tool_calls: [], interrupted: false, truncated: false, content: "Please confirm your postal code." };
    }, async () => { throw new Error("prediction must not run"); }, new AbortController().signal, followup, ignoreText);
    expect(completions).toBe(2);
    expect(systemPrompt).toContain("five-digit Helsinki postal code");
    expect(systemPrompt).toContain("Do not call tools");
    expect(answer).toBe("Please confirm your postal code.");
  });

  test("bounds follow-up turns and falls back when the model repeats an ungrounded tool call", async () => {
    let completions = 0;
    let choices: string[] = [];
    const answer = await agentTurn(messages, async () => {
      completions++;
      return call(JSON.stringify({ ...input, Postinumero: "00200" }));
    }, async () => { throw new Error("prediction must not run"); }, new AbortController().signal,
    async (_messages, allowedChoices) => {
      choices = allowedChoices;
      return allowedChoices[0];
    }, ignoreText);
    expect(completions).toBe(2);
    expect(choices[0]).toContain("five-digit Helsinki postal code");
    expect(answer).toBe(choices[0]);
  });

  test("rejects malformed tool calls", async () => {
    const run = async () => { throw new Error("prediction must not run"); };
    await expect(agentTurn(messages, async () => call("not json"), run, new AbortController().signal, followup, ignoreText)).rejects.toThrow("invalid property details");
  });

  test("surfaces prediction errors and cancelled turns", async () => {
    await expect(agentTurn(messages, async () => call(JSON.stringify(input)), async () => { throw new Error("service unavailable"); }, new AbortController().signal, followup, ignoreText)).rejects.toThrow("service unavailable");
    const controller = new AbortController();
    controller.abort();
    await expect(agentTurn(messages, async () => call(JSON.stringify(input)), async () => { throw new Error("unexpected"); }, controller.signal, followup, ignoreText)).rejects.toThrow("cancelled");
  });

  test("streams the model's response only with response guardrails off", async () => {
    const updates: string[] = [];
    const answer = await agentTurn(messages, async (_history, onContent) => {
      onContent?.("Hello");
      onContent?.("Hello there.");
      return { tool_calls: [], interrupted: false, truncated: false, content: "Hello there." };
    }, async () => { throw new Error("unexpected"); }, new AbortController().signal,
    async () => { throw new Error("guarded follow-up was used"); }, (text) => updates.push(text), false);
    expect(updates).toEqual(["Hello", "Hello there."]);
    expect(answer).toBe("Hello there.");

    await agentTurn(messages, async (_history, onContent) => {
      expect(onContent).toBeUndefined();
      return { tool_calls: [], interrupted: false, truncated: false, content: "Unverified response" };
    }, async () => { throw new Error("unexpected"); }, new AbortController().signal, followup, ignoreText);
  });

  test("keeps tool validation and surfaces errors with response guardrails off", async () => {
    const updates: string[] = [];
    let completions = 0;
    const answer = await agentTurn(messages, async (_history, onContent, _onReasoning, options) => {
      completions++;
      if (completions === 1) {
        onContent?.("Checking...");
        return call(JSON.stringify({ ...input, Postinumero: "00200" }));
      }
      expect(options?.allowTools).toBe(false);
      onContent?.("Please confirm your postal code.");
      return { tool_calls: [], interrupted: false, truncated: false, content: "Please confirm your postal code." };
    }, async () => { throw new Error("prediction must not run"); }, new AbortController().signal, followup, (text) => updates.push(text), false);
    expect(answer).toBe("Please confirm your postal code.");
    expect(updates).toEqual(["Checking...", "", "Please confirm your postal code."]);
    await expect(agentTurn(messages, async () => ({ tool_calls: [], interrupted: false, truncated: false, content: "" }),
      async () => { throw new Error("unexpected"); }, new AbortController().signal, followup, ignoreText, false)).rejects.toThrow("empty response");
  });

  test("shows the real API result when a tool is called with guardrails off", async () => {
    const answer = await agentTurn(messages, async () => call(JSON.stringify(input)),
      async (received) => ({ ...received, predicted_price_eur_m2: 8123, unit: "EUR/m2" }),
      new AbortController().signal, followup, ignoreText, false);
    expect(answer).toContain("8,123 EUR/m²");
  });

  test("ignores late or cancelled unguarded model updates", async () => {
    const updates: string[] = [];
    let update: ((text: string) => void) | undefined;
    await agentTurn(messages, async (_history, onContent) => {
      update = onContent;
      return { tool_calls: [], interrupted: false, truncated: false, content: "Done." };
    }, async () => { throw new Error("unexpected"); }, new AbortController().signal, followup, (text) => updates.push(text), false);
    update?.("late");
    expect(updates).toEqual([]);

    const controller = new AbortController();
    await expect(agentTurn(messages, async (_history, onContent) => {
      controller.abort();
      onContent?.("late");
      return { tool_calls: [], interrupted: false, truncated: false, content: "Done." };
    }, async () => { throw new Error("unexpected"); }, controller.signal, followup, (text) => updates.push(text), false)).rejects.toThrow("cancelled");
    expect(updates).toEqual([]);
  });

  test("streams reasoning with guardrails on and retains the final parsed reasoning for a tool result", async () => {
    const updates: string[] = [];
    const answer = await agentTurn(messages, async (_history, onContent, onReasoning) => {
      expect(onContent).toBeUndefined();
      onReasoning?.("Checking");
      onReasoning?.("Checking details");
      return { ...call(JSON.stringify(input)), reasoning_content: "Checking details." };
    }, async (received) => ({ ...received, predicted_price_eur_m2: 8123, unit: "EUR/m2" }),
    new AbortController().signal, followup, ignoreText, true, (text) => updates.push(text));
    expect(updates).toEqual(["Checking", "Checking details", "Checking details."]);
    expect(answer).toContain("8,123 EUR/m²");
  });

  test("surfaces final-only reasoning with guardrails off without mixing it with the answer", async () => {
    const reasoning: string[] = [];
    const text: string[] = [];
    const answer = await agentTurn(messages, async (_history, onContent) => {
      onContent?.("Answer");
      return { tool_calls: [], interrupted: false, truncated: false, content: "Answer", reasoning_content: "Thought" };
    }, async () => { throw new Error("unexpected"); }, new AbortController().signal, followup,
    (value) => text.push(value), false, (value) => reasoning.push(value));
    expect(text).toEqual(["Answer"]);
    expect(reasoning).toEqual(["Thought"]);
    expect(answer).toBe("Answer");
  });

  test("ignores late or cancelled reasoning updates", async () => {
    const updates: string[] = [];
    let update: ((text: string) => void) | undefined;
    await agentTurn(messages, async (_history, _onContent, onReasoning) => {
      update = onReasoning;
      return { tool_calls: [], interrupted: false, truncated: false };
    }, async () => { throw new Error("unexpected"); }, new AbortController().signal, followup, ignoreText, true, (text) => updates.push(text));
    update?.("late");
    const controller = new AbortController();
    await expect(agentTurn(messages, async (_history, _onContent, onReasoning) => {
      controller.abort();
      onReasoning?.("cancelled");
      return { tool_calls: [], interrupted: false, truncated: false, reasoning_content: "cancelled" };
    }, async () => { throw new Error("unexpected"); }, controller.signal, followup, ignoreText, true, (text) => updates.push(text))).rejects.toThrow("cancelled");
    expect(updates).toEqual([]);
  });
});
