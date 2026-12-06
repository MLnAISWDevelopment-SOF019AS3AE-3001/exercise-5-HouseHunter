import type { getModelPath, downloadModel, deleteModel } from "../model/ModelStore";
import type { loadSettings, saveSettings, Settings } from "./SettingsStore";

export default class SettingsWorkflow {
  constructor(private readonly deps: {
    save: typeof saveSettings;
    download: typeof downloadModel;
    remove: typeof deleteModel;
    findModel: typeof getModelPath;
    load: typeof loadSettings;
  }) {}

  async loadWithModel(onSettings: (settings: Settings) => void) {
    const settings = await this.deps.load();
    onSettings(settings);
    const path = await this.deps.findModel();
    return { settings, downloaded: !!path };
  }

  saveSettings(settings: Settings) {
    return this.deps.save(settings);
  }

  async downloadModel(settings: Settings, onSaved: (settings: Settings) => void, onProgress: (progress: number | null) => void) {
    const saved = await this.deps.save(settings);
    onSaved(saved);
    await this.deps.download(onProgress);
  }

  removeModel() {
    return this.deps.remove();
  }
}
