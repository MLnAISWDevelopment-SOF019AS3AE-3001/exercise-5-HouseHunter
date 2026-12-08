import * as SecureStore from "expo-secure-store";
import { validateUrl } from "../prediction/PredictionValidator";

export type Settings = { apiUrl: string; courseKey: string; reasoningMaxLines: number; mcpUrl?: string };
export type AgentTool = "predict_housing_price";
export type AgentToolPreferences = Record<AgentTool, boolean>;
const KEY = "househunter.settings";
const GUARDRAILS_KEY = "househunter.responseGuardrails";
const GUARDRAILS_WARNINGS_KEY = "househunter.showGuardrailsWarnings";
const AGENT_TOOL_KEYS: Record<AgentTool, string> = {
  predict_housing_price: "househunter.agentTool.predict_housing_price",
};
const DEFAULT_REASONING_MAX_LINES = 5;
const MIN_REASONING_MAX_LINES = 1;
const MAX_REASONING_MAX_LINES = 10;
const defaults: Settings = { apiUrl: "", courseKey: "", reasoningMaxLines: DEFAULT_REASONING_MAX_LINES };
const defaultAgentTools: AgentToolPreferences = { predict_housing_price: true };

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
    if (value.mcpUrl !== undefined && typeof value.mcpUrl !== "string") {
      throw new Error("Saved MCP URL is invalid.");
    }
    const savedReasoningMaxLines = value.reasoningMaxLines;
    const reasoningMaxLines = savedReasoningMaxLines === undefined ? DEFAULT_REASONING_MAX_LINES : savedReasoningMaxLines;
    if (typeof reasoningMaxLines !== "number" || !Number.isInteger(reasoningMaxLines) || reasoningMaxLines < MIN_REASONING_MAX_LINES || reasoningMaxLines > MAX_REASONING_MAX_LINES) {
      throw new Error("Saved reasoning height setting is invalid.");
    }
    return { apiUrl: value.apiUrl, courseKey: value.courseKey, reasoningMaxLines, ...(value.mcpUrl ? { mcpUrl: value.mcpUrl } : {}) };
  }

  async saveSettings(settings: Settings): Promise<Settings> {
    const apiUrl = this.validate(settings.apiUrl);
    if (!settings.courseKey.trim()) throw new Error("Enter the course key.");
    if (!Number.isInteger(settings.reasoningMaxLines) || settings.reasoningMaxLines < MIN_REASONING_MAX_LINES || settings.reasoningMaxLines > MAX_REASONING_MAX_LINES) {
      throw new Error("Reasoning height must be between 1 and 10 lines.");
    }
    const mcpUrl = settings.mcpUrl?.trim() ? this.validate(settings.mcpUrl) : undefined;
    const value = { apiUrl, courseKey: settings.courseKey.trim(), reasoningMaxLines: settings.reasoningMaxLines, ...(mcpUrl ? { mcpUrl } : {}) };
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

  async loadAgentTools(): Promise<AgentToolPreferences> {
    const preferences = { ...defaultAgentTools };
    for (const tool of Object.keys(AGENT_TOOL_KEYS) as AgentTool[]) {
      const saved = await this.storage.getItemAsync(AGENT_TOOL_KEYS[tool]);
      if (saved === null) continue;
      if (saved === "true") preferences[tool] = true;
      else if (saved === "false") preferences[tool] = false;
      else throw new Error("Saved agent tool setting is invalid.");
    }
    return preferences;
  }

  async saveAgentTool(tool: AgentTool, enabled: boolean): Promise<void> {
    await this.storage.setItemAsync(AGENT_TOOL_KEYS[tool], String(enabled));
  }
}

const settingsStore = new SettingsStore();
export const loadSettings = settingsStore.loadSettings.bind(settingsStore);
export const saveSettings = settingsStore.saveSettings.bind(settingsStore);
export const loadResponseGuardrails = settingsStore.loadResponseGuardrails.bind(settingsStore);
export const saveResponseGuardrails = settingsStore.saveResponseGuardrails.bind(settingsStore);
export const loadGuardrailsWarnings = settingsStore.loadGuardrailsWarnings.bind(settingsStore);
export const saveGuardrailsWarnings = settingsStore.saveGuardrailsWarnings.bind(settingsStore);
export const loadAgentTools = settingsStore.loadAgentTools.bind(settingsStore);
export const saveAgentTool = settingsStore.saveAgentTool.bind(settingsStore);
