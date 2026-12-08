import { afterEach, expect, mock, test } from "bun:test";
import React, { useEffect } from "react";
import { act, create, ReactTestRenderer } from "react-test-renderer";
import type { LlamaContext } from "llama.rn";

let fontScale = 1;
let finishCompletion: (() => void) | undefined;
let emit: Parameters<LlamaContext["completion"]>[1];
const timing = {
  cache_n: 0, prompt_n: 0, prompt_ms: 0, prompt_per_token_ms: 0, prompt_per_second: 0,
  predicted_n: 0, predicted_ms: 0, predicted_per_token_ms: 0, predicted_per_second: 0,
};
mock.module("react-native", () => ({
  ActivityIndicator: "ActivityIndicator", KeyboardAvoidingView: "KeyboardAvoidingView",
  Pressable: "Pressable", ScrollView: "ScrollView", Text: "Text", TextInput: "TextInput", View: "View",
  Alert: { alert: () => {} }, Linking: { openURL: async () => {} },
  Platform: { OS: "ios" }, useWindowDimensions: () => ({ fontScale }), TurboModuleRegistry: { get: () => null },
  StyleSheet: { create: (styles: object) => styles },
}));
mock.module("react-native-safe-area-context", () => ({ SafeAreaView: "SafeAreaView" }));
mock.module("react-native-enriched-markdown", () => ({ EnrichedMarkdownText: "EnrichedMarkdownText" }));
mock.module("expo-router", () => ({ useFocusEffect: (effect: () => () => void) => useEffect(effect, [effect]) }));
mock.module("../features/model/ModelStore", () => ({ getModelPath: async () => "file:///model" }));
mock.module("../features/settings/SettingsStore", () => ({
  loadAgentTools: async () => ({ predict_housing_price: true }),
  saveAgentTool: async () => {},
  loadSettings: async () => ({ apiUrl: "https://housing.example", courseKey: "synthetic-key", reasoningMaxLines: 5 }),
  saveSettings: async (value: { apiUrl: string; courseKey: string; reasoningMaxLines: number }) => value,
  loadResponseGuardrails: async () => false,
  saveResponseGuardrails: async () => {},
  loadGuardrailsWarnings: async () => true,
  saveGuardrailsWarnings: async () => {},
}));
mock.module("llama.rn", () => ({
  initLlama: async () => ({
    completion: async (_params: Parameters<LlamaContext["completion"]>[0], update: Parameters<LlamaContext["completion"]>[1]) => {
      emit = update;
      await new Promise<void>((resolve) => { finishCompletion = resolve; });
      return {
        text: "Hello there", content: "Hello there", reasoning_content: "", tool_calls: [],
        chat_format: 0, tokens_predicted: 0, tokens_evaluated: 0, draft_tokens: 0, draft_tokens_accepted: 0,
        truncated: false, stopped_eos: false, stopped_word: "", stopped_limit: 0, stopping_word: "",
        context_full: false, interrupted: false, tokens_cached: 0, timings: timing,
      };
    },
    stopCompletion: async () => { finishCompletion?.(); },
    release: async () => {},
  }),
}));

const { ActivityIndicator, Text } = await import("react-native");
const { default: Chat } = await import("../app/chat");
const { useSettingsState } = await import("../features/settings/useSettingsState");
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer | undefined;

afterEach(async () => {
  if (renderer) await act(async () => renderer?.unmount());
  renderer = undefined;
  finishCompletion = undefined;
  emit = undefined;
});

test("renders streamed response before completion and commits it after completion", async () => {
  await act(async () => { renderer = create(<Chat />); });
  if (!renderer) throw new Error("Screen did not render.");
  const screen = renderer;
  await act(async () => {
    screen.root.findByProps({ accessibilityLabel: "Message" }).props.onChangeText("Hello");
  });
  await act(async () => {
    screen.root.findByProps({ accessibilityLabel: "Send message" }).props.onPress();
  });
  expect(screen.root.findByProps({ accessibilityLabel: "Send message" }).props.disabled).toBe(true);
  expect(emit).toBeDefined();
  await act(async () => { emit?.({ token: "", content: "Partial response" }); });
  expect(screen.root.findAllByType(Text).some((node) => node.children.join("") === "Partial response")).toBe(true);
  expect(screen.root.findAllByType(ActivityIndicator)).toHaveLength(1);
  await act(async () => { finishCompletion?.(); });
  expect(screen.root.findAllByType(Text).some((node) => node.children.join("") === "Hello there")).toBe(true);
  expect(screen.root.findAllByType(ActivityIndicator)).toHaveLength(0);
});

test("limits expanded reasoning to the configured line height and makes it scrollable", async () => {
  await act(async () => { renderer = create(<Chat />); });
  if (!renderer) throw new Error("Screen did not render.");
  const screen = renderer;
  await act(async () => { screen.root.findByProps({ accessibilityLabel: "Message" }).props.onChangeText("Hello"); });
  await act(async () => { screen.root.findByProps({ accessibilityLabel: "Send message" }).props.onPress(); });
  await act(async () => { emit?.({ token: "", reasoning_content: "A long chain of thought" }); });
  const reasoning = screen.root.findByProps({ accessibilityLabel: "Model reasoning content" });
  expect(reasoning.props.nestedScrollEnabled).toBe(true);
  expect(reasoning.props.style).toEqual({ maxHeight: 110 });
  fontScale = 2;
  await act(async () => { screen.update(<Chat />); });
  expect(screen.root.findByProps({ accessibilityLabel: "Model reasoning content" }).props.style).toEqual({ maxHeight: 220 });
  fontScale = 1;
});

test("cancels a streaming turn while retaining the user's message", async () => {
  await act(async () => { renderer = create(<Chat />); });
  if (!renderer) throw new Error("Screen did not render.");
  const screen = renderer;
  await act(async () => { screen.root.findByProps({ accessibilityLabel: "Message" }).props.onChangeText("Question"); });
  await act(async () => { screen.root.findByProps({ accessibilityLabel: "Send message" }).props.onPress(); });
  await act(async () => { emit?.({ token: "", content: "Partial response" }); });
  const cancel = screen.root.findAllByProps({ accessibilityRole: "button" })
    .find((button) => button.findAllByType(Text).some((node) => node.children.join("") === "Cancel"));
  if (!cancel) throw new Error("Cancel button not found.");
  await act(async () => { cancel.props.onPress(); });
  expect(screen.root.findAllByProps({ accessibilityRole: "alert" })
    .some((node) => node.children.join("").includes("Chat cancelled."))).toBe(true);
  expect(screen.root.findAllByType(Text).some((node) => node.children.join("") === "Question")).toBe(true);
  expect(screen.root.findAllByType(Text).some((node) => node.children.join("") === "Partial response")).toBe(false);
  expect(screen.root.findAllByType(ActivityIndicator)).toHaveLength(0);
});

test("reflects shared preference saves while chat remains mounted", async () => {
  await act(async () => { renderer = create(<Chat />); });
  if (!renderer) throw new Error("Screen did not render.");
  const screen = renderer;
  expect(screen.root.findAllByProps({ accessibilityLabel: "Dismiss guardrails warning" })).toHaveLength(1);
  await act(async () => { screen.root.findByProps({ accessibilityLabel: "Message" }).props.onChangeText("Hello"); });
  await act(async () => { screen.root.findByProps({ accessibilityLabel: "Send message" }).props.onPress(); });
  await act(async () => { emit?.({ token: "", reasoning_content: "Reasoning" }); });
  await act(async () => {
    await useSettingsState.getState().saveSettings({ apiUrl: "https://housing.example", courseKey: "synthetic-key", reasoningMaxLines: 8 });
    await useSettingsState.getState().saveGuardrails(true);
  });
  expect(screen.root.findByProps({ accessibilityLabel: "Model reasoning content" }).props.style).toEqual({ maxHeight: 176 });
  expect(screen.root.findAllByProps({ accessibilityLabel: "Dismiss guardrails warning" })).toHaveLength(0);
  await act(async () => {
    await useSettingsState.getState().saveGuardrails(false);
  });
  expect(screen.root.findAllByProps({ accessibilityLabel: "Dismiss guardrails warning" })).toHaveLength(1);
  await act(async () => {
    await useSettingsState.getState().saveWarnings(false);
  });
  expect(screen.root.findAllByProps({ accessibilityLabel: "Dismiss guardrails warning" })).toHaveLength(0);
});
