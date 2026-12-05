import { beforeEach, expect, mock, test } from "bun:test";

const stored = new Map<string, string>();
mock.module("expo-secure-store", () => ({
  getItemAsync: async (key: string) => stored.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => { stored.set(key, value); },
}));

const { loadResponseGuardrails, loadSettings, saveResponseGuardrails, saveSettings } = await import("./settings");

beforeEach(() => {
  stored.clear();
  stored.set("househunter.settings", JSON.stringify({
    apiUrl: "https://housing.example",
    courseKey: "synthetic-key",
    modelUrl: "https://old.example/model.gguf",
  }));
});

test("legacy user-selected model URLs are ignored and removed on save", async () => {
  const settings = await loadSettings();
  expect(settings).toEqual({ apiUrl: "https://housing.example", courseKey: "synthetic-key" });
  await saveSettings(settings);
  expect(JSON.parse(stored.get("househunter.settings")!)).toEqual(settings);
});

test("response guardrails default to enabled and persist independently of connection settings", async () => {
  expect(await loadResponseGuardrails()).toBe(true);
  await saveResponseGuardrails(false);
  expect(await loadResponseGuardrails()).toBe(false);
  await saveSettings(await loadSettings());
  expect(await loadResponseGuardrails()).toBe(false);
  await saveResponseGuardrails(true);
  expect(await loadResponseGuardrails()).toBe(true);
});

test("rejects an invalid saved response guardrails setting", async () => {
  stored.set("househunter.responseGuardrails", "invalid");
  await expect(loadResponseGuardrails()).rejects.toThrow("invalid");
});
