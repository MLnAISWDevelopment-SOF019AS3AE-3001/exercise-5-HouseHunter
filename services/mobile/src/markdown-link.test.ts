import { expect, test } from "bun:test";
import { validateMarkdownLink } from "./markdown-link";

test("accepts web links and preserves their paths, queries, and fragments", () => {
  expect(validateMarkdownLink("https://example.com/property?id=1#details")).toBe("https://example.com/property?id=1#details");
  expect(validateMarkdownLink("http://example.com/")).toBe("http://example.com/");
});

test("rejects malformed, non-web, and credential-bearing links", () => {
  for (const value of ["not a url", "javascript:alert(1)", "file:///private", "https://user:password@example.com/"]) {
    expect(() => validateMarkdownLink(value)).toThrow();
  }
});
