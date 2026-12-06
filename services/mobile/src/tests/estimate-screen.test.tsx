import { afterEach, expect, mock, test } from "bun:test";
import React from "react";
import { act, create, ReactTestRenderer } from "react-test-renderer";

mock.module("react-native", () => ({
  ActivityIndicator: "ActivityIndicator",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  Text: "Text",
  TextInput: "TextInput",
  View: "View",
  StyleSheet: { create: (styles: object) => styles },
}));
mock.module("react-native-safe-area-context", () => ({ SafeAreaView: "SafeAreaView" }));
mock.module("expo-secure-store", () => ({
  getItemAsync: async () => JSON.stringify({ apiUrl: "https://housing.example", courseKey: "synthetic-key", reasoningMaxLines: 5 }),
}));

const { default: Estimate } = await import("../app/estimate");
const originalFetch = globalThis.fetch;
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let renderer: ReactTestRenderer | undefined;

afterEach(async () => {
  if (renderer) await act(async () => renderer?.unmount());
  renderer = undefined;
  globalThis.fetch = originalFetch;
});

async function renderScreen() {
  await act(async () => { renderer = create(<Estimate />); });
  if (!renderer) throw new Error("Screen did not render.");
  return renderer;
}

test("shows validation errors without sending a request", async () => {
  let requested = false;
  globalThis.fetch = Object.assign(async () => {
    requested = true;
    throw new Error("unexpected request");
  }, { preconnect: originalFetch.preconnect });
  const screen = await renderScreen();
  await act(async () => { screen.root.findByProps({ accessibilityRole: "button" }).props.onPress(); });
  expect(screen.root.findByProps({ accessibilityRole: "alert" }).children.join("")).toContain("five-digit");
  expect(requested).toBe(false);
});

test("submits property details and displays the returned estimate", async () => {
  let body: unknown;
  globalThis.fetch = Object.assign(async (_url: RequestInfo | URL, init?: RequestInit) => {
    body = JSON.parse(String(init?.body));
    return Response.json({
      Vuosi: 2025, Postinumero: "00100 Helsinki", Talotyyppi: "Kerrostalo yksiöt",
      predicted_price_eur_m2: 8123.46, unit: "EUR/m2",
    });
  }, { preconnect: originalFetch.preconnect });
  const screen = await renderScreen();
  await act(async () => {
    screen.root.findByProps({ accessibilityLabel: "Helsinki postal code" }).props.onChangeText("00100");
    screen.root.findAllByProps({ accessibilityRole: "radio" })[0].props.onPress();
  });
  await act(async () => { screen.root.findByProps({ accessibilityRole: "button" }).props.onPress(); });
  expect(body).toEqual({ Vuosi: 2025, Postinumero: "00100", Talotyyppi: "Kerrostalo yksiöt" });
  expect(screen.root.findByProps({ accessibilityRole: "summary" }).children.join("")).toContain("8,123.46 EUR/m²");
});

test("cancels a pending estimate and displays the cancellation", async () => {
  let signal: AbortSignal | undefined;
  globalThis.fetch = Object.assign((_url: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
    signal = init?.signal ?? undefined;
    signal?.addEventListener("abort", () => reject(new Error("aborted")));
  }), { preconnect: originalFetch.preconnect });
  const screen = await renderScreen();
  await act(async () => {
    screen.root.findByProps({ accessibilityLabel: "Helsinki postal code" }).props.onChangeText("00100");
    screen.root.findAllByProps({ accessibilityRole: "radio" })[0].props.onPress();
  });
  await act(async () => { screen.root.findByProps({ accessibilityRole: "button" }).props.onPress(); });
  const buttons = screen.root.findAllByProps({ accessibilityRole: "button" });
  expect(buttons).toHaveLength(2);
  expect(buttons[0].props.disabled).toBe(true);
  await act(async () => { buttons[1].props.onPress(); });
  expect(signal?.aborted).toBe(true);
  expect(screen.root.findByProps({ accessibilityRole: "alert" }).children.join("")).toContain("Request cancelled.");
  expect(screen.root.findByProps({ accessibilityRole: "button" }).props.disabled).toBe(false);
});
