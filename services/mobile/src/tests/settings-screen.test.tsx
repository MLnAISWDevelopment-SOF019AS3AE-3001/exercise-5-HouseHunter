import { afterEach, expect, mock, test } from "bun:test";
import React, { useEffect } from "react";
import { act, create, ReactTestRenderer } from "react-test-renderer";

let saved = { apiUrl: "https://housing.example", courseKey: "synthetic-key", reasoningMaxLines: 5 };
let rejectSave = false;
let savedAgentTools = { predict_housing_price: true };
let rejectAgentToolSave = false;
mock.module("react-native", () => ({
  ActivityIndicator: "ActivityIndicator", Pressable: "Pressable", ScrollView: "ScrollView",
  Text: "Text", TextInput: "TextInput", View: "View",
  StyleSheet: { create: (styles: object) => styles },
}));
mock.module("react-native-safe-area-context", () => ({ SafeAreaView: "SafeAreaView" }));
mock.module("expo-router", () => ({ useFocusEffect: (effect: () => () => void) => useEffect(effect, [effect]) }));
mock.module("../features/model/ModelStore", () => ({
  getModelPath: async () => null, downloadModel: async () => {}, deleteModel: async () => {},
}));
mock.module("../features/settings/SettingsStore", () => ({
  loadAgentTools: async () => savedAgentTools,
  saveAgentTool: async (_tool: "predict_housing_price", enabled: boolean) => {
    if (rejectAgentToolSave) throw new Error("tool preference save failed");
    savedAgentTools = { predict_housing_price: enabled };
  },
  loadSettings: async () => saved,
  saveSettings: async (value: typeof saved) => {
    if (rejectSave) throw new Error("save failed");
    saved = value;
    return value;
  },
  loadResponseGuardrails: async () => true, saveResponseGuardrails: async () => {},
  loadGuardrailsWarnings: async () => true, saveGuardrailsWarnings: async () => {},
}));

const { default: SettingsScreen } = await import("../app/settings");
const { useSettingsState } = await import("../features/settings/useSettingsState");
const { Text } = await import("react-native");
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer | undefined;

afterEach(async () => {
  if (renderer) await act(async () => renderer?.unmount());
  renderer = undefined;
});

test("keeps edits local until saved and retains saved state when saving fails", async () => {
  await act(async () => { renderer = create(<SettingsScreen />); });
  if (!renderer) throw new Error("Screen did not render.");
  const screen = renderer;
  await act(async () => { screen.root.findByProps({ accessibilityLabel: "Reasoning maximum lines" }).props.onChangeText("8"); });
  await act(async () => { screen.root.findByProps({ accessibilityLabel: "MCP lookup base URL" }).props.onChangeText("https://mcp.example"); });
  expect(useSettingsState.getState().settings?.reasoningMaxLines).toBe(5);
  const save = () => screen.root.findAllByProps({ accessibilityRole: "button" })
    .find((button) => button.findAllByType(Text).some((node) => node.children.join("") === "Save settings"));
  if (!save()) throw new Error("Save button not found.");
  rejectSave = true;
  await act(async () => { save()?.props.onPress(); });
  expect(useSettingsState.getState().settings?.reasoningMaxLines).toBe(5);
  expect(screen.root.findAllByProps({ accessibilityRole: "alert" }).some((node) => node.children.join("").includes("save failed"))).toBe(true);
  rejectSave = false;
  await act(async () => { save()?.props.onPress(); });
  expect(useSettingsState.getState().settings?.reasoningMaxLines).toBe(8);
  expect(useSettingsState.getState().settings?.mcpUrl).toBe("https://mcp.example");
});

test("saves the housing price prediction tool preference immediately", async () => {
  await act(async () => { renderer = create(<SettingsScreen />); });
  if (!renderer) throw new Error("Screen did not render.");
  const screen = renderer;
  const toolToggle = screen.root.findByProps({ accessibilityLabel: "Housing price prediction tool" });
  expect(toolToggle.props.accessibilityState.checked).toBe(true);
  await act(async () => { toolToggle.props.onPress(); });
  expect(savedAgentTools.predict_housing_price).toBe(false);
  expect(useSettingsState.getState().agentTools).toEqual({ predict_housing_price: false });
});
