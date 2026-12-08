import { expect, test } from "bun:test";
import type { LlamaContext } from "llama.rn";
import ChatSession from "./ChatSession";

type Dependencies = ConstructorParameters<typeof ChatSession>[0];
type Context = Awaited<ReturnType<Dependencies["initialize"]>>;
const timing = {
  cache_n: 0, prompt_n: 0, prompt_ms: 0, prompt_per_token_ms: 0, prompt_per_second: 0,
  predicted_n: 0, predicted_ms: 0, predicted_per_token_ms: 0, predicted_per_second: 0,
};
const result = {
  text: "Hello", content: "Hello", reasoning_content: "", tool_calls: [],
  chat_format: 0, tokens_predicted: 0, tokens_evaluated: 0, draft_tokens: 0, draft_tokens_accepted: 0,
  truncated: false, stopped_eos: false, stopped_word: "", stopped_limit: 0, stopping_word: "",
  context_full: false, interrupted: false, tokens_cached: 0, timings: timing,
};
const settings = { apiUrl: "https://housing.example", mcpUrl: "https://mcp.example", courseKey: "synthetic-key", reasoningMaxLines: 5 };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function dependencies(context: Context, overrides: Partial<Dependencies> = {}): Dependencies {
  return {
    findModel: async () => "file:///model",
    initialize: async () => context,
    loadAgentTools: async () => ({ predict_housing_price: true }),
    loadSettings: async () => settings,
    loadGuardrails: async () => false,
    predict: async () => { throw new Error("unexpected prediction"); },
    lookupPostalCodes: async () => { throw new Error("unexpected lookup"); },
    ...overrides,
  };
}

function context(completion: Context["completion"] = async () => result): Context {
  return { completion, stopCompletion: async () => {}, release: async () => {} };
}

test("publishes live text and reasoning before completing a turn and reuses the context", async () => {
  const gate = deferred<void>();
  const started = deferred<void>();
  const calls: string[] = [];
  let late: Parameters<LlamaContext["completion"]>[1];
  const instance = context(async (_params, update) => {
    late = update;
    update?.({ token: "", content: "Hel", reasoning_content: "Thinking" });
    started.resolve();
    await gate.promise;
    update?.({ token: "", content: "Hello", reasoning_content: "Thinking done" });
    return { ...result, reasoning_content: "Thinking done" };
  });
  instance.stopCompletion = async () => { calls.push("stop"); };
  instance.release = async () => { calls.push("release"); };
  const session = new ChatSession(dependencies(instance, {
    initialize: async () => { calls.push("initialize"); return instance; },
  }));
  const snapshots: ReturnType<typeof session.getSnapshot>[] = [];
  const unsubscribe = session.subscribe(() => snapshots.push(session.getSnapshot()));
  const pending = session.send(" Hello ");
  await started.promise;
  expect(session.getSnapshot()).toMatchObject({ busy: true, draft: "Hel", draftReasoning: "Thinking" });
  await session.send("ignored");
  expect(session.getSnapshot().messages).toHaveLength(1);
  gate.resolve();
  await pending;
  expect(session.getSnapshot()).toMatchObject({
    busy: false, draft: "", messages: [
      { role: "user", content: "Hello" },
      { role: "assistant", content: "Hello", reasoning: "Thinking done", guardrailsOff: true },
    ],
  });
  const before = session.getSnapshot();
  late?.({ token: "", content: "late" });
  expect(session.getSnapshot()).toBe(before);
  expect(snapshots.some((state) => state.draft === "Hel" && state.busy)).toBe(true);
  expect(session.getSnapshot()).toBe(session.getSnapshot());
  await session.send("Again");
  await session.cancel();
  await session.release();
  await session.release();
  unsubscribe();
  expect(calls).toEqual(["initialize", "stop", "stop", "release"]);
});

test("releases a context initialized after cancellation", async () => {
  const initialized = deferred<Context>();
  const started = deferred<void>();
  let released = false;
  const instance = context(async () => { throw new Error("unexpected completion"); });
  instance.release = async () => { released = true; };
  const session = new ChatSession(dependencies(instance, {
    initialize: () => { started.resolve(); return initialized.promise; },
  }));
  const pending = session.send("Hello");
  await started.promise;
  await session.cancel();
  initialized.resolve(instance);
  await pending;
  expect(released).toBe(true);
  expect(session.getSnapshot()).toMatchObject({ busy: false, error: "Chat cancelled.", messages: [{ role: "user", content: "Hello" }] });
});

test("waits for abandoned initialization cleanup before a reactivated session initializes", async () => {
  const initialized = deferred<Context>();
  const started = deferred<void>();
  const releaseGate = deferred<void>();
  let released = false;
  let initializations = 0;
  const instance = context(async () => { throw new Error("unexpected completion"); });
  instance.release = async () => { await releaseGate.promise; released = true; };
  const session = new ChatSession(dependencies(instance, {
    initialize: async () => {
      initializations++;
      if (initializations === 1) { started.resolve(); return initialized.promise; }
      return context();
    },
  }));
  const pending = session.send("Hello");
  await started.promise;
  const cleanup = session.release();
  session.activate();
  const next = session.send("Again");
  initialized.resolve(instance);
  await Promise.resolve();
  expect(initializations).toBe(1);
  releaseGate.resolve();
  await cleanup;
  await pending;
  await next;
  expect(released).toBe(true);
  expect(initializations).toBe(2);
  expect(session.getSnapshot()).toMatchObject({ busy: false, error: "", messages: [
    { role: "user", content: "Hello" }, { role: "user", content: "Again" },
    { role: "assistant", content: "Hello" },
  ] });
  await session.release();
});

test("ignores streaming callbacks after cancellation", async () => {
  const gate = deferred<void>();
  const started = deferred<void>();
  let emit: Parameters<LlamaContext["completion"]>[1];
  const session = new ChatSession(dependencies(context(async (_params, update) => {
    emit = update;
    started.resolve();
    await gate.promise;
    return result;
  })));
  const pending = session.send("Hello");
  await started.promise;
  emit?.({ token: "", content: "Before" });
  await session.cancel();
  emit?.({ token: "", content: "After", reasoning_content: "After" });
  expect(session.getSnapshot()).toMatchObject({ draft: "Before", draftReasoning: "" });
  gate.resolve();
  await pending;
  expect(session.getSnapshot()).toMatchObject({ busy: false, error: "Chat cancelled.", draft: "" });
  expect(session.getSnapshot().messages).toHaveLength(1);
  await session.release();
});

test("streams only allowed guarded follow-up prefixes", async () => {
  const gate = deferred<void>();
  const started = deferred<void>();
  const choice = "Please provide: year, five-digit Helsinki postal code, housing type. Choose Kerrostalo yksiöt, Kerrostalo kaksiot, Kerrostalo kolmiot+, or Rivitalot yhteensä.";
  const instance = context(async (params, update) => {
    if (!params.grammar) {
      update?.({ token: "", content: "Unverified response" });
      return { ...result, text: "", content: "" };
    }
    expect(params.grammar).toContain(JSON.stringify(choice));
    update?.({ token: "Please" });
    started.resolve();
    await gate.promise;
    update?.({ token: choice.slice(6) });
    return { ...result, text: choice, content: "" };
  });
  const session = new ChatSession(dependencies(instance, { loadGuardrails: async () => true }));
  const pending = session.send("Hello");
  await started.promise;
  expect(session.getSnapshot()).toMatchObject({ busy: true, draft: "Please", draftGuardrails: true });
  gate.resolve();
  await pending;
  expect(session.getSnapshot().messages[1]).toMatchObject({ content: choice, guardrailsOff: false });
  await session.release();
});

test("adds a follow-up system prompt and withholds tools for ungrounded inputs", async () => {
  const input = { Vuosi: 2025, Postinumero: "00100", Talotyyppi: "Kerrostalo yksiöt" };
  let completions = 0;
  const instance = context(async (params) => {
    completions++;
    if (completions === 1) {
      return {
        ...result,
        tool_calls: [{ type: "function", function: { name: "predict_housing_price", arguments: JSON.stringify(input) } }],
      };
    }
    expect(params.tools).toBeUndefined();
    expect(params.tool_choice).toBeUndefined();
    expect(params.messages).toContainEqual(expect.objectContaining({
      role: "system",
      content: expect.stringContaining("Do not call tools"),
    }));
    return { ...result, content: "Please provide the year, postal code, and housing type." };
  });
  const session = new ChatSession(dependencies(instance, {
    loadGuardrails: async () => true,
    predict: async () => { throw new Error("prediction must not run"); },
  }));
  await session.send("00320");
  expect(completions).toBe(2);
  expect(session.getSnapshot()).toMatchObject({
    busy: false,
    error: "",
    messages: [
      { role: "user", content: "00320" },
      { role: "assistant", content: "Please provide the year, postal code, and housing type." },
    ],
  });
  await session.release();
});

test("keeps ordinary chat available and omits the prediction tool when disabled", async () => {
  let configuredTools: unknown = "unset";
  const instance = context(async (params) => {
    configuredTools = params.tools;
    return { ...result, content: "Hello there." };
  });
  const session = new ChatSession(dependencies(instance, {
    loadAgentTools: async () => ({ predict_housing_price: false }),
    loadGuardrails: async () => false,
  }));
  await session.send("Hello");
  expect(configuredTools).toBeUndefined();
  expect(session.getSnapshot()).toMatchObject({
    busy: false, error: "",
    messages: [{ role: "user", content: "Hello" }, { role: "assistant", content: "Hello there." }],
  });
  await session.release();
});

test("does not execute a disabled prediction tool if the model requests it anyway", async () => {
  const input = { Vuosi: 2025, Postinumero: "00100", Talotyyppi: "Kerrostalo yksiöt" };
  let predictionRan = false;
  let configuredTools: unknown = "unset";
  const instance = context(async (params) => {
    configuredTools = params.tools;
    return {
      ...result,
      tool_calls: [{ type: "function", function: { name: "predict_housing_price", arguments: JSON.stringify(input) } }],
    };
  });
  const session = new ChatSession(dependencies(instance, {
    loadAgentTools: async () => ({ predict_housing_price: false }),
    predict: async () => { predictionRan = true; throw new Error("unexpected prediction"); },
  }));
  await session.send("2025 00100 Kerrostalo yksiöt");
  expect(configuredTools).toBeUndefined();
  expect(predictionRan).toBe(false);
  expect(session.getSnapshot().error).toContain("turned off in Settings");
  await session.release();
});

test("keeps busy while waiting for a verified prediction and loads configuration per turn", async () => {
  const gate = deferred<void>();
  const started = deferred<void>();
  const connections: string[] = [];
  let guardrails = true;
  let url = "https://first.example";
  const input = { Vuosi: 2025, Postinumero: "00100", Talotyyppi: "Kerrostalo yksiöt" } as const;
  const instance = context(async () => ({
    ...result,
    tool_calls: [{ type: "function", function: { name: "predict_housing_price", arguments: JSON.stringify(input) } }],
  }));
  const session = new ChatSession(dependencies(instance, {
    loadSettings: async () => ({ ...settings, apiUrl: url }),
    loadGuardrails: async () => guardrails,
    predict: async (connection) => {
      connections.push(connection.url);
      started.resolve();
      await gate.promise;
      return { ...input, predicted_price_eur_m2: 8123, unit: "EUR/m2" };
    },
  }));
  const pending = session.send("2025 00100 Kerrostalo yksiöt");
  await started.promise;
  expect(session.getSnapshot()).toMatchObject({ busy: true, draft: "", draftGuardrails: true });
  guardrails = false;
  url = "https://second.example";
  gate.resolve();
  await pending;
  expect(session.getSnapshot().messages[1]).toMatchObject({ guardrailsOff: false });
  expect(session.getSnapshot().messages[1].content).toContain("8,123 EUR/m²");
  await session.send("2025 00100 Kerrostalo yksiöt");
  expect(session.getSnapshot().messages[3]).toMatchObject({ guardrailsOff: true });
  expect(connections).toEqual(["https://first.example", "https://second.example"]);
  await session.release();
});

test("passes the postal tool and calls the MCP service for an area", async () => {
  let completions = 0;
  const instance = context(async (params) => {
    completions++;
    expect(JSON.stringify(params.tools)).toContain("lookup_postal_codes");
    if (completions === 1) return {
      ...result,
      tool_calls: [{ type: "function", function: { name: "lookup_postal_codes", arguments: JSON.stringify({ area: "Kallio" }) } }],
    };
    return { ...result, tool_calls: [] };
  });
  const session = new ChatSession(dependencies(instance, {
    lookupPostalCodes: async (connection, area) => {
      expect(connection).toEqual({ url: settings.mcpUrl, courseKey: settings.courseKey });
      expect(area).toBe("Kallio");
      return [{ postal_code: "00530", label: "00530  Kallio (Helsinki)" }];
    },
  }));
  await session.send("Find Kallio");
  expect(session.getSnapshot().messages[1].content).toContain("00530");
  await session.release();
});

test("reports missing models and preference errors", async () => {
  const session = new ChatSession(dependencies(context(), {
    findModel: async () => null,
    loadGuardrails: async () => { throw new Error("invalid guardrails"); },
  }));
  await session.send("Hello");
  expect(session.getSnapshot()).toMatchObject({ busy: false, error: "invalid guardrails" });

  const missing = new ChatSession(dependencies(context(), { findModel: async () => null }));
  await missing.send("Hello");
  expect(missing.getSnapshot().error).toContain("Download the selected model");
});
