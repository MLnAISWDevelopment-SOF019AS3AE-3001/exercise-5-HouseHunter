import * as SecureStore from "expo-secure-store";
import { validateUrl } from "./prediction";

export type Settings = { apiUrl: string; courseKey: string };
const KEY = "househunter.settings";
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
