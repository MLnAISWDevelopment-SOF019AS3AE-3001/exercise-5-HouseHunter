import { create } from "zustand";
import {
  loadAgentTools, loadGuardrailsWarnings, loadResponseGuardrails, loadSettings,
  saveAgentTool, saveGuardrailsWarnings, saveResponseGuardrails, saveSettings,
} from "./SettingsStore";
import type { AgentTool, AgentToolPreferences, Settings } from "./SettingsStore";

type Dependencies = {
  loadAgentTools: typeof loadAgentTools;
  saveAgentTool: typeof saveAgentTool;
  loadSettings: typeof loadSettings;
  saveSettings: typeof saveSettings;
  loadGuardrails: typeof loadResponseGuardrails;
  saveGuardrails: typeof saveResponseGuardrails;
  loadWarnings: typeof loadGuardrailsWarnings;
  saveWarnings: typeof saveGuardrailsWarnings;
};

type State = {
  agentTools: AgentToolPreferences | null;
  settings: Settings | null;
  guardrails: boolean | null;
  showWarnings: boolean | null;
  loadAgentTools: () => Promise<AgentToolPreferences>;
  saveAgentTool: (tool: AgentTool, enabled: boolean) => Promise<void>;
  loadSettings: () => Promise<Settings>;
  saveSettings: (value: Settings) => Promise<Settings>;
  loadGuardrails: () => Promise<boolean>;
  saveGuardrails: (value: boolean) => Promise<void>;
  loadWarnings: () => Promise<boolean>;
  saveWarnings: (value: boolean) => Promise<void>;
};

function queue() {
  let pending: Promise<void> = Promise.resolve();
  return <T>(operation: () => Promise<T>): Promise<T> => {
    const result = pending.then(operation);
    pending = result.then(() => undefined, () => undefined);
    return result;
  };
}

export function createSettingsState(deps: Dependencies) {
  const agentToolsQueue = queue();
  const settingsQueue = queue();
  const guardrailsQueue = queue();
  const warningsQueue = queue();
  return create<State>((set, get) => ({
    agentTools: null,
    settings: null,
    guardrails: null,
    showWarnings: null,
    loadAgentTools: () => agentToolsQueue(async () => {
      try {
        const agentTools = await deps.loadAgentTools();
        set({ agentTools });
        return agentTools;
      } catch (error) {
        set({ agentTools: null });
        throw error;
      }
    }),
    saveAgentTool: (tool, enabled) => agentToolsQueue(async () => {
      const current = get().agentTools ?? await deps.loadAgentTools();
      await deps.saveAgentTool(tool, enabled);
      set({ agentTools: { ...current, [tool]: enabled } });
    }),
    loadSettings: () => settingsQueue(async () => {
      const settings = await deps.loadSettings();
      set({ settings });
      return settings;
    }),
    saveSettings: (value) => settingsQueue(async () => {
      const settings = await deps.saveSettings(value);
      set({ settings });
      return settings;
    }),
    loadGuardrails: () => guardrailsQueue(async () => {
      try {
        const guardrails = await deps.loadGuardrails();
        set({ guardrails });
        return guardrails;
      } catch (error) {
        set({ guardrails: null });
        throw error;
      }
    }),
    saveGuardrails: (value) => guardrailsQueue(async () => {
      await deps.saveGuardrails(value);
      set({ guardrails: value });
    }),
    loadWarnings: () => warningsQueue(async () => {
      try {
        const showWarnings = await deps.loadWarnings();
        set({ showWarnings });
        return showWarnings;
      } catch (error) {
        set({ showWarnings: null });
        throw error;
      }
    }),
    saveWarnings: (value) => warningsQueue(async () => {
      await deps.saveWarnings(value);
      set({ showWarnings: value });
    }),
  }));
}

export const useSettingsState = createSettingsState({
  loadAgentTools, saveAgentTool,
  loadSettings, saveSettings,
  loadGuardrails: loadResponseGuardrails, saveGuardrails: saveResponseGuardrails,
  loadWarnings: loadGuardrailsWarnings, saveWarnings: saveGuardrailsWarnings,
});
