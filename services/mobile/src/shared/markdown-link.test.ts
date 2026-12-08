import { expect, test } from "bun:test";
import MarkdownLinkOpener from "./MarkdownLinkOpener";
import MarkdownLinkValidator, { validateMarkdownLink } from "./MarkdownLinkValidator";

test("accepts web links and preserves their paths, queries, and fragments", () => {
  expect(new MarkdownLinkValidator().validate("https://example.com/property?id=1#details")).toBe("https://example.com/property?id=1#details");
  expect(validateMarkdownLink("http://example.com/")).toBe("http://example.com/");
});

test("requires confirmation and reports invalid or failed link openings", async () => {
  const errors: string[] = [];
  const opened: string[] = [];
  let confirm: (() => void) | undefined;
  const opener = new MarkdownLinkOpener((_url, open) => { confirm = open; }, async (url) => {
    opened.push(url);
    throw new Error("Open failed");
  }, (message) => errors.push(message));
  opener.open("javascript:alert(1)");
  expect(errors[0]).toContain("Only web links");
  expect(confirm).toBeUndefined();
  opener.open("https://example.com");
  expect(opened).toEqual([]);
  confirm?.();
  await Promise.resolve();
  expect(opened).toEqual(["https://example.com/"]);
  expect(errors[1]).toBe("Open failed");
});

test("rejects malformed, non-web, and credential-bearing links", () => {
  for (const value of ["not a url", "javascript:alert(1)", "file:///private", "https://user:password@example.com/"]) {
    expect(() => validateMarkdownLink(value)).toThrow();
  }
});
