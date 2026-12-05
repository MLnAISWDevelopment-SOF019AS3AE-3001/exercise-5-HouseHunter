import * as SecureStore from "expo-secure-store";
import { validateUrl } from "./prediction";

export type Settings = { apiUrl: string; courseKey: string };
const KEY = "househunter.settings";
const GUARDRAILS_KEY = "househunter.responseGuardrails";
const GUARDRAILS_WARNINGS_KEY = "househunter.showGuardrailsWarnings";
const defaults: Settings = { apiUrl: "", courseKey: "" };

export async function loadSettings(): Promise<Settings> {
  const saved = await SecureStore.getItemAsync(KEY);
  if (!saved) return defaults;
  const parsed: unknown = JSON.parse(saved);
  if (!parsed || typeof parsed !== "object") throw new Error("Saved settings are invalid.");
  const value = parsed as Record<string, unknown>;
  if (typeof value.apiUrl !== "string" || typeof value.courseKey !== "string") {
    throw new Error("Saved settings are invalid.");
  }
  return { apiUrl: value.apiUrl, courseKey: value.courseKey };
}

export async function saveSettings(settings: Settings): Promise<Settings> {
  const apiUrl = validateUrl(settings.apiUrl);
  if (!settings.courseKey.trim()) throw new Error("Enter the course key.");
  const value = { apiUrl, courseKey: settings.courseKey.trim() };
  await SecureStore.setItemAsync(KEY, JSON.stringify(value));
  return value;
}

export async function loadResponseGuardrails(): Promise<boolean> {
  const saved = await SecureStore.getItemAsync(GUARDRAILS_KEY);
  if (saved === null || saved === "true") return true;
  if (saved === "false") return false;
  throw new Error("Saved response guardrails setting is invalid.");
}

export async function saveResponseGuardrails(enabled: boolean): Promise<void> {
  await SecureStore.setItemAsync(GUARDRAILS_KEY, String(enabled));
}

export async function loadGuardrailsWarnings(): Promise<boolean> {
  const saved = await SecureStore.getItemAsync(GUARDRAILS_WARNINGS_KEY);
  if (saved === null || saved === "true") return true;
  if (saved === "false") return false;
  throw new Error("Saved guardrails warnings setting is invalid.");
}

export async function saveGuardrailsWarnings(enabled: boolean): Promise<void> {
  await SecureStore.setItemAsync(GUARDRAILS_WARNINGS_KEY, String(enabled));
}
