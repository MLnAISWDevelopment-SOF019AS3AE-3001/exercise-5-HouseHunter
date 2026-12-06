import { expect, test } from "bun:test";
import type { LlamaContext } from "llama.rn";
import ChatWorkflow from "./ChatWorkflow";

const settings = { apiUrl: "https://housing.example", courseKey: "synthetic-key" };
const messages = [{ role: "user", content: "Hello" }] as const;
const timing = {
  cache_n: 0, prompt_n: 0, prompt_ms: 0, prompt_per_token_ms: 0, prompt_per_second: 0,
  predicted_n: 0, predicted_ms: 0, predicted_per_token_ms: 0, predicted_per_second: 0,
};

test("chat reuses its native context and stops before releasing it", async () => {
  const calls: string[] = [];
  const context = {
    completion: async () => ({
      text: "Hello", content: "Hello", reasoning_content: "", tool_calls: [],
      chat_format: 0, tokens_predicted: 0, tokens_evaluated: 0, draft_tokens: 0, draft_tokens_accepted: 0,
      truncated: false, stopped_eos: false, stopped_word: "", stopped_limit: 0, stopping_word: "",
      context_full: false, interrupted: false, tokens_cached: 0, timings: timing,
    }),
    stopCompletion: async () => { calls.push("stop"); },
    release: async () => { calls.push("release"); },
  };
  const workflow = new ChatWorkflow(async () => "file:///model", async () => { calls.push("initialize"); return context; });
  const run = () => workflow.run([...messages], settings, false, new AbortController().signal, () => true, () => {}, () => {});
  expect(await run()).toBe("Hello");
  expect(await run()).toBe("Hello");
  await workflow.stop();
  await workflow.release();
  await workflow.release();
  expect(calls).toEqual(["initialize", "stop", "stop", "release"]);
});

test("chat releases a context initialized after cancellation", async () => {
  const controller = new AbortController();
  let released = false;
  const context = {
    completion: async () => { throw new Error("unexpected completion"); },
    stopCompletion: async () => {},
    release: async () => { released = true; },
  };
  let finish: ((value: typeof context) => void) | undefined;
  const workflow = new ChatWorkflow(async () => "file:///model", () => new Promise((resolve) => { finish = resolve; }));
  const pending = workflow.run([...messages], settings, true, controller.signal, () => true, () => {}, () => {});
  await Promise.resolve();
  controller.abort();
  finish?.(context);
  await expect(pending).rejects.toThrow("Chat cancelled");
  expect(released).toBe(true);
});

test("guarded chat generates and publishes an allowed follow-up", async () => {
  const updates: string[] = [];
  let grammar = "";
  const choice = "Please provide: year, five-digit Helsinki postal code, housing type. Choose Kerrostalo yksiöt, Kerrostalo kaksiot, Kerrostalo kolmiot+, or Rivitalot yhteensä.";
  const context = {
    completion: async (params: Parameters<LlamaContext["completion"]>[0]) => {
      grammar = params.grammar ?? grammar;
      return {
        text: params.grammar ? choice : "", content: "", reasoning_content: "", tool_calls: [],
        chat_format: 0, tokens_predicted: 0, tokens_evaluated: 0, draft_tokens: 0, draft_tokens_accepted: 0,
        truncated: false, stopped_eos: false, stopped_word: "", stopped_limit: 0, stopping_word: "",
        context_full: false, interrupted: false, tokens_cached: 0, timings: timing,
      };
    },
    stopCompletion: async () => {},
    release: async () => {},
  };
  const workflow = new ChatWorkflow(async () => "file:///model", async () => context);
  expect(await workflow.run([...messages], settings, true, new AbortController().signal, () => true, (value) => updates.push(value), () => {})).toBe(choice);
  expect(grammar).toContain(JSON.stringify(choice));
  expect(updates).toEqual([choice]);
  await workflow.release();
});

test("chat reports a missing model without initializing", async () => {
  const workflow = new ChatWorkflow(async () => null, async () => { throw new Error("unexpected initialization"); });
  await expect(workflow.run([...messages], settings, true, new AbortController().signal, () => true, () => {}, () => {}))
    .rejects.toThrow("Download the selected model");
});
