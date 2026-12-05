import * as SecureStore from "expo-secure-store";
import { validateUrl } from "./prediction";

export const DEFAULT_MODEL_URL =
  "https://huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf/resolve/675cff42a74c774d6cb76f76d8eacb49b48c9b93/gemma-4-E2B_q4_0-it.gguf";

export type Settings = { apiUrl: string; courseKey: string; modelUrl: string };
const KEY = "househunter.settings";
const defaults: Settings = { apiUrl: "", courseKey: "", modelUrl: DEFAULT_MODEL_URL };

export async function loadSettings(): Promise<Settings> {
  const saved = await SecureStore.getItemAsync(KEY);
  if (!saved) return defaults;
  const parsed: unknown = JSON.parse(saved);
  if (!parsed || typeof parsed !== "object") throw new Error("Saved settings are invalid.");
  const value = parsed as Record<string, unknown>;
  if (typeof value.apiUrl !== "string" || typeof value.courseKey !== "string" || typeof value.modelUrl !== "string") {
    throw new Error("Saved settings are invalid.");
  }
  return { apiUrl: value.apiUrl, courseKey: value.courseKey, modelUrl: value.modelUrl };
}

export async function saveSettings(settings: Settings): Promise<Settings> {
  const apiUrl = validateUrl(settings.apiUrl);
  const modelUrl = validateUrl(settings.modelUrl);
  if (!settings.courseKey.trim()) throw new Error("Enter the course key.");
  const value = { apiUrl, modelUrl, courseKey: settings.courseKey.trim() };
  await SecureStore.setItemAsync(KEY, JSON.stringify(value));
  return value;
}
