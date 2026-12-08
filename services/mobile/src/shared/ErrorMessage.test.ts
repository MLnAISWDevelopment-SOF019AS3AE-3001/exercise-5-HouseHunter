import { expect, test } from "bun:test";
import ErrorMessage, { messageOf } from "./ErrorMessage";

test("formats errors and unknown failures", () => {
  expect(new ErrorMessage().from(new Error("failed"))).toBe("failed");
  expect(messageOf(null)).toBe("Something went wrong. Please try again.");
});
