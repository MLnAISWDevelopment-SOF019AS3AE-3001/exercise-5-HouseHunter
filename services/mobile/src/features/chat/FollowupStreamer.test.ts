import { expect, test } from "bun:test";
import FollowupStreamer, { streamFollowup } from "./FollowupStreamer";

test("publishes generated tokens incrementally before generation finishes", async () => {
  const updates: string[] = [];
  let release: (() => void) | undefined;
  const completed = new Promise<void>((resolve) => { release = resolve; });
  const pending = new FollowupStreamer().stream([{ role: "user", content: "Hello" }], ["Please provide a year."],
    async (_prompt, grammar, onToken) => {
      expect(grammar).toBe('root ::= "Please provide a year."');
      onToken("Please");
      onToken(" provide");
      await completed;
      onToken(" a year.");
      return { text: "Please provide a year.", interrupted: false, truncated: false };
    },
    (text) => updates.push(text), new AbortController().signal);
  expect(updates).toEqual(["Please", "Please provide"]);
  release?.();
  expect(await pending).toBe("Please provide a year.");
  expect(updates).toEqual(["Please", "Please provide", "Please provide a year."]);
});

test("does not publish unapproved model text", async () => {
  const updates: string[] = [];
  const result = streamFollowup([], ["Please provide a year."],
    async (_prompt, _grammar, onToken) => {
      onToken("Please");
      onToken(" pay 5000 EUR");
      return { text: "Please pay 5000 EUR", interrupted: false, truncated: false };
    },
    (text) => updates.push(text), new AbortController().signal);
  await expect(result).rejects.toThrow("invalid");
  expect(updates).toEqual(["Please"]);
});

test("stops publishing tokens after cancellation", async () => {
  const updates: string[] = [];
  const controller = new AbortController();
  const result = streamFollowup([], ["Please provide a year."],
    async (_prompt, _grammar, onToken) => {
      onToken("Please");
      controller.abort();
      onToken(" provide a year.");
      return { text: "Please provide a year.", interrupted: false, truncated: false };
    },
    (text) => updates.push(text), controller.signal);
  await expect(result).rejects.toThrow("cancelled");
  expect(updates).toEqual(["Please"]);
});
