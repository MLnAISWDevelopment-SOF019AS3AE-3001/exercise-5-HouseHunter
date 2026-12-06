import { describe, expect, test } from "bun:test";
import LlamaLifecycle, { releaseContext, stopCompletion } from "./LlamaLifecycle";

describe("llama context lifecycle", () => {
  test("stops and releases when native stop returns undefined", async () => {
    const calls: string[] = [];
    await new LlamaLifecycle().release({
      stopCompletion() { calls.push("stop"); },
      release() { calls.push("release"); },
    });
    expect(calls).toEqual(["stop", "release"]);
  });

  test("waits for asynchronous stop before releasing", async () => {
    const calls: string[] = [];
    await releaseContext({
      async stopCompletion() { await Promise.resolve(); calls.push("stop"); },
      release() { calls.push("release"); },
    });
    expect(calls).toEqual(["stop", "release"]);
  });

  test("surfaces stop failures and still releases the context", async () => {
    let released = false;
    await expect(releaseContext({
      stopCompletion() { throw new Error("stop failed"); },
      release() { released = true; },
    })).rejects.toThrow("stop failed");
    expect(released).toBe(true);
    await expect(stopCompletion({ stopCompletion() { throw new Error("stop failed"); } })).rejects.toThrow("stop failed");
  });
});
