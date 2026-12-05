import { expect, mock, test } from "bun:test";

let stored: string | null = JSON.stringify({
  apiUrl: "https://housing.example",
  courseKey: "synthetic-key",
  modelUrl: "https://old.example/model.gguf",
});
mock.module("expo-secure-store", () => ({
  getItemAsync: async () => stored,
  setItemAsync: async (_key: string, value: string) => { stored = value; },
}));

const { loadSettings, saveSettings } = await import("./settings");

test("legacy user-selected model URLs are ignored and removed on save", async () => {
  const settings = await loadSettings();
  expect(settings).toEqual({ apiUrl: "https://housing.example", courseKey: "synthetic-key" });
  await saveSettings(settings);
  expect(JSON.parse(stored!)).toEqual(settings);
});
