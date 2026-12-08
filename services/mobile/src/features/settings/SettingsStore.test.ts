import { beforeEach, expect, mock, test } from "bun:test";

const stored = new Map<string, string>();
let failWrite = false;
mock.module("expo-secure-store", () => ({
  getItemAsync: async (key: string) => stored.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    if (failWrite) throw new Error("Secure storage unavailable.");
    stored.set(key, value);
  },
}));

const {
  loadAgentTools, loadGuardrailsWarnings, loadResponseGuardrails, loadSettings,
  saveAgentTool, saveGuardrailsWarnings, saveResponseGuardrails, saveSettings,
  default: SettingsStore,
} = await import("./SettingsStore");

beforeEach(() => {
  failWrite = false;
  stored.clear();
  stored.set("househunter.settings", JSON.stringify({
    apiUrl: "https://housing.example",
    courseKey: "synthetic-key",
    modelUrl: "https://old.example/model.gguf",
  }));
});

test("legacy user-selected model URLs are ignored and removed on save", async () => {
  const settings = await new SettingsStore().loadSettings();
  expect(settings).toEqual({ apiUrl: "https://housing.example", courseKey: "synthetic-key", reasoningMaxLines: 5 });
  await saveSettings(settings);
  expect(JSON.parse(stored.get("househunter.settings")!)).toEqual(settings);
});

test("loads and persists a configured reasoning height", async () => {
  const settings = { ...(await loadSettings()), reasoningMaxLines: 8 };
  await saveSettings(settings);
  expect(await loadSettings()).toEqual(settings);
});

test("persists an optional trusted MCP lookup URL and rejects insecure URLs", async () => {
  const settings = { ...(await loadSettings()), mcpUrl: " https://mcp.example/ " };
  await saveSettings(settings);
  expect((await loadSettings()).mcpUrl).toBe("https://mcp.example");
  await expect(saveSettings({ ...settings, mcpUrl: "http://mcp.example" })).rejects.toThrow("HTTPS");
  expect((await loadSettings()).mcpUrl).toBe("https://mcp.example");
});

test("rejects an invalid saved reasoning height", async () => {
  stored.set("househunter.settings", JSON.stringify({
    apiUrl: "https://housing.example", courseKey: "synthetic-key", reasoningMaxLines: 11,
  }));
  await expect(loadSettings()).rejects.toThrow("reasoning height");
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

test("guardrails warnings default to visible and persist independently of other settings", async () => {
  expect(await loadGuardrailsWarnings()).toBe(true);
  await saveGuardrailsWarnings(false);
  await saveResponseGuardrails(false);
  await saveSettings(await loadSettings());
  expect(await loadGuardrailsWarnings()).toBe(false);
  expect(await loadResponseGuardrails()).toBe(false);
  await saveGuardrailsWarnings(true);
  expect(await loadGuardrailsWarnings()).toBe(true);
  expect(await loadResponseGuardrails()).toBe(false);
});

test("rejects an invalid saved guardrails warnings setting", async () => {
  stored.set("househunter.showGuardrailsWarnings", "invalid");
  await expect(loadGuardrailsWarnings()).rejects.toThrow("invalid");
});

test("a failed warning preference save surfaces the error without changing the saved value", async () => {
  failWrite = true;
  await expect(saveGuardrailsWarnings(false)).rejects.toThrow("Secure storage unavailable.");
  expect(await loadGuardrailsWarnings()).toBe(true);
});

test("agent tool preferences default to enabled and persist independently of other settings", async () => {
  expect(await loadAgentTools()).toEqual({ predict_housing_price: true });
  await saveAgentTool("predict_housing_price", false);
  expect(await loadAgentTools()).toEqual({ predict_housing_price: false });
  await saveSettings(await loadSettings());
  expect(await loadAgentTools()).toEqual({ predict_housing_price: false });
  await saveAgentTool("predict_housing_price", true);
  expect(await loadAgentTools()).toEqual({ predict_housing_price: true });
});

test("rejects an invalid saved agent tool setting", async () => {
  stored.set("househunter.agentTool.predict_housing_price", "invalid");
  await expect(loadAgentTools()).rejects.toThrow("agent tool");
});

test("a failed agent tool preference save surfaces the error without changing the saved value", async () => {
  failWrite = true;
  await expect(saveAgentTool("predict_housing_price", false)).rejects.toThrow("Secure storage unavailable.");
  expect(await loadAgentTools()).toEqual({ predict_housing_price: true });
});
