import { expect, mock, test } from "bun:test";

mock.module("expo-secure-store", () => ({}));
const { createSettingsState } = await import("./useSettingsState");

const settings = { apiUrl: "https://housing.example", courseKey: "synthetic-key", reasoningMaxLines: 5 };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function dependencies() {
  return {
    loadAgentTools: async () => ({ predict_housing_price: true }),
    saveAgentTool: async (_tool: "predict_housing_price", _enabled: boolean) => {},
    loadSettings: async () => settings,
    saveSettings: async (value: typeof settings) => value,
    loadGuardrails: async () => true,
    saveGuardrails: async (_value: boolean) => {},
    loadWarnings: async () => true,
    saveWarnings: async (_value: boolean) => {},
  };
}

test("publishes saved values to subscribers only after storage succeeds", async () => {
  const gate = deferred<void>();
  const store = createSettingsState({
    ...dependencies(),
    saveSettings: async (value) => { await gate.promise; return value; },
  });
  await store.getState().loadSettings();
  const seen: number[] = [];
  const unsubscribe = store.subscribe((state) => { if (state.settings) seen.push(state.settings.reasoningMaxLines); });
  const next = { ...settings, reasoningMaxLines: 8 };
  const saving = store.getState().saveSettings(next);
  expect(store.getState().settings).toEqual(settings);
  gate.resolve();
  await saving;
  expect(store.getState().settings).toEqual(next);
  expect(seen).toEqual([8]);
  unsubscribe();
});

test("serializes stale reads and overlapping writes for each preference", async () => {
  const gate = deferred<boolean>();
  const writes: boolean[] = [];
  const store = createSettingsState({
    ...dependencies(),
    loadWarnings: () => gate.promise,
    saveWarnings: async (value) => { writes.push(value); },
  });
  const loading = store.getState().loadWarnings();
  const first = store.getState().saveWarnings(false);
  const second = store.getState().saveWarnings(true);
  expect(writes).toEqual([]);
  gate.resolve(true);
  await Promise.all([loading, first, second]);
  expect(writes).toEqual([false, true]);
  expect(store.getState().showWarnings).toBe(true);
});

test("surfaces storage failures without publishing failed saves and continues processing", async () => {
  let fail = true;
  const store = createSettingsState({
    ...dependencies(),
    loadSettings: async () => {
      if (fail) throw new Error("settings load failed");
      return settings;
    },
    saveGuardrails: async () => { if (fail) throw new Error("save failed"); },
    loadWarnings: async () => { throw new Error("load failed"); },
  });
  await store.getState().loadGuardrails();
  await expect(store.getState().saveGuardrails(false)).rejects.toThrow("save failed");
  expect(store.getState().guardrails).toBe(true);
  await expect(store.getState().loadWarnings()).rejects.toThrow("load failed");
  expect(store.getState().showWarnings).toBeNull();
  fail = false;
  await store.getState().loadSettings();
  await store.getState().saveGuardrails(false);
  expect(store.getState().guardrails).toBe(false);
  fail = true;
  await expect(store.getState().loadSettings()).rejects.toThrow("settings load failed");
  expect(store.getState().settings).toEqual(settings);
});

test("publishes an agent tool preference only after storage succeeds", async () => {
  let fail = true;
  const store = createSettingsState({
    ...dependencies(),
    saveAgentTool: async () => { if (fail) throw new Error("tool preference save failed"); },
  });
  await store.getState().loadAgentTools();
  await expect(store.getState().saveAgentTool("predict_housing_price", false)).rejects.toThrow("tool preference save failed");
  expect(store.getState().agentTools).toEqual({ predict_housing_price: true });
  fail = false;
  await store.getState().saveAgentTool("predict_housing_price", false);
  expect(store.getState().agentTools).toEqual({ predict_housing_price: false });
});
