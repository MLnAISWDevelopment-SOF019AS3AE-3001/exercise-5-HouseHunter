import { describe, expect, test } from "bun:test";
import ModelConfig, { parseModelConfig } from "./ModelConfig";

describe("project model configuration", () => {
  test("accepts an HTTPS model URL and exact size", () => {
    expect(new ModelConfig().parse("https://models.example/model.gguf", "1234")).toEqual({
      url: "https://models.example/model.gguf",
      size: 1234,
    });
  });

  test("rejects missing or invalid configuration", () => {
    expect(() => parseModelConfig(undefined, "1234")).toThrow("not configured");
    expect(() => parseModelConfig("http://models.example/model.gguf", "1234")).toThrow("HTTPS");
    expect(() => parseModelConfig("https://models.example/model.gguf", undefined)).toThrow("size");
    expect(() => parseModelConfig("https://models.example/model.gguf", "1.5")).toThrow("size");
  });
});
