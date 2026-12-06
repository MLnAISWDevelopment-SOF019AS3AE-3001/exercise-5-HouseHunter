import * as SecureStore from "expo-secure-store";
import { validateUrl } from "../prediction/PredictionValidator";

export type Settings = { apiUrl: string; courseKey: string };
const KEY = "househunter.settings";
const GUARDRAILS_KEY = "househunter.responseGuardrails";
const GUARDRAILS_WARNINGS_KEY = "househunter.showGuardrailsWarnings";
const defaults: Settings = { apiUrl: "", courseKey: "" };

export default class SettingsStore {
  constructor(
    private readonly storage: Pick<typeof SecureStore, "getItemAsync" | "setItemAsync"> = SecureStore,
    private readonly validate = validateUrl,
  ) {}

  async loadSettings(): Promise<Settings> {
    const saved = await this.storage.getItemAsync(KEY);
    if (!saved) return defaults;
    const parsed: unknown = JSON.parse(saved);
    if (!parsed || typeof parsed !== "object") throw new Error("Saved settings are invalid.");
    const value = parsed as Record<string, unknown>;
    if (typeof value.apiUrl !== "string" || typeof value.courseKey !== "string") {
      throw new Error("Saved settings are invalid.");
    }
    return { apiUrl: value.apiUrl, courseKey: value.courseKey };
  }

  async saveSettings(settings: Settings): Promise<Settings> {
    const apiUrl = this.validate(settings.apiUrl);
    if (!settings.courseKey.trim()) throw new Error("Enter the course key.");
    const value = { apiUrl, courseKey: settings.courseKey.trim() };
    await this.storage.setItemAsync(KEY, JSON.stringify(value));
    return value;
  }

  async loadResponseGuardrails(): Promise<boolean> {
    const saved = await this.storage.getItemAsync(GUARDRAILS_KEY);
    if (saved === null || saved === "true") return true;
    if (saved === "false") return false;
    throw new Error("Saved response guardrails setting is invalid.");
  }

  async saveResponseGuardrails(enabled: boolean): Promise<void> {
    await this.storage.setItemAsync(GUARDRAILS_KEY, String(enabled));
  }

  async loadGuardrailsWarnings(): Promise<boolean> {
    const saved = await this.storage.getItemAsync(GUARDRAILS_WARNINGS_KEY);
    if (saved === null || saved === "true") return true;
    if (saved === "false") return false;
    throw new Error("Saved guardrails warnings setting is invalid.");
  }

  async saveGuardrailsWarnings(enabled: boolean): Promise<void> {
    await this.storage.setItemAsync(GUARDRAILS_WARNINGS_KEY, String(enabled));
  }
}

const settingsStore = new SettingsStore();
export const loadSettings = settingsStore.loadSettings.bind(settingsStore);
export const saveSettings = settingsStore.saveSettings.bind(settingsStore);
export const loadResponseGuardrails = settingsStore.loadResponseGuardrails.bind(settingsStore);
export const saveResponseGuardrails = settingsStore.saveResponseGuardrails.bind(settingsStore);
export const loadGuardrailsWarnings = settingsStore.loadGuardrailsWarnings.bind(settingsStore);
export const saveGuardrailsWarnings = settingsStore.saveGuardrailsWarnings.bind(settingsStore);
