import { describe, expect, test } from "bun:test";
import {
  buildLocalReasoningPrompt,
  createStreamingChunks,
  parseLocalReasoningResponse,
  REASONING_MODE_KEY,
} from "./reasoning";

describe("local reasoning mode", () => {
  test("keeps the prompt unchanged when reasoning is disabled", () => {
    expect(buildLocalReasoningPrompt("slot extraction", false)).toBe(
      "slot extraction",
    );
  });

  test("adds an internal reasoning instruction when enabled", () => {
    const result = buildLocalReasoningPrompt("slot extraction", true);
    expect(result).toContain("Reason carefully");
    expect(result).toContain("REASONING:");
    expect(result).toContain("JSON:");
  });

  test("uses a mobile-only preference key", () => {
    expect(REASONING_MODE_KEY).toBe("local-reasoning-mode");
  });

  test("separates reasoning text from the model JSON", () => {
    expect(
      parseLocalReasoningResponse(
        'REASONING:\nThe postal code is 00100.\nJSON:\n{"in_scope":true,"year":2025,"postal_code":"00100","housing_type":null}',
      ),
    ).toEqual({
      reasoning: "The postal code is 00100.",
      jsonText:
        '{"in_scope":true,"year":2025,"postal_code":"00100","housing_type":null}',
    });
  });

  test("keeps JSON-only responses free of reasoning text", () => {
    expect(
      parseLocalReasoningResponse('{"in_scope":false,"year":null,"postal_code":null,"housing_type":null}'),
    ).toEqual({
      reasoning: null,
      jsonText: '{"in_scope":false,"year":null,"postal_code":null,"housing_type":null}',
    });
  });

  test("splits text into progressive chunks for the mobile UI", () => {
    expect(createStreamingChunks("reason", 2)).toEqual([
      "re",
      "as",
      "on",
    ]);
  });

  test("returns partial reasoning before the JSON brace arrives", () => {
    expect(
      parseLocalReasoningResponse("REASONING:\nThe postal"),
    ).toEqual({
      reasoning: "The postal",
      jsonText: "",
    });
  });
});
