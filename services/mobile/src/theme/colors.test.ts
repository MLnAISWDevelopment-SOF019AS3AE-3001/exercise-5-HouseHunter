import { describe, expect, it } from "bun:test";
import { APP_COLORS, DARK_APP_COLORS, getAppColors } from "./colors";

describe("getAppColors", () => {
  it("uses the light palette for light and unspecified schemes", () => {
    expect(getAppColors("light")).toBe(APP_COLORS);
    expect(getAppColors(null)).toBe(APP_COLORS);
  });

  it("uses the dark palette for dark mode", () => {
    expect(getAppColors("dark")).toBe(DARK_APP_COLORS);
  });
});
