import * as FileSystem from "expo-file-system/legacy";
import * as SecureStore from "expo-secure-store";
import { getModelConfig } from "./ModelConfig";

const MODEL_SOURCE = "househunter.modelSource";
export default class ModelStore {
  private static downloadInProgress = false;

  constructor(
    private readonly files: Pick<typeof FileSystem, "documentDirectory" | "getInfoAsync" | "deleteAsync" | "moveAsync" | "createDownloadResumable"> = FileSystem,
    private readonly storage: Pick<typeof SecureStore, "getItemAsync" | "setItemAsync" | "deleteItemAsync"> = SecureStore,
    private readonly getConfig = getModelConfig,
  ) {}

  private modelPath(): string {
    if (!this.files.documentDirectory) throw new Error("Model storage is unavailable.");
    return `${this.files.documentDirectory}housing-model.gguf`;
  }

  async getModelPath(): Promise<string | null> {
    const { url, size } = this.getConfig();
    const saved = await this.storage.getItemAsync(MODEL_SOURCE);
    if (saved !== url) return null;
    const info = await this.files.getInfoAsync(this.modelPath());
    if (!info.exists || info.isDirectory || info.size !== size) return null;
    return info.uri;
  }

  async downloadModel(
    onProgress: (progress: number | null) => void,
  ): Promise<void> {
    if (ModelStore.downloadInProgress) throw new Error("A model download is already in progress.");
    const { url, size } = this.getConfig();
    const path = this.modelPath();
    const partial = `${path}.partial`;
    ModelStore.downloadInProgress = true;
    try {
      await this.storage.deleteItemAsync(MODEL_SOURCE);
      await this.files.deleteAsync(path, { idempotent: true });
      await this.files.deleteAsync(partial, { idempotent: true });
      const task = this.files.createDownloadResumable(url, partial, {}, ({ totalBytesWritten, totalBytesExpectedToWrite }) => {
        onProgress(totalBytesExpectedToWrite > 0 ? totalBytesWritten / totalBytesExpectedToWrite : null);
      });
      const result = await task.downloadAsync();
      if (!result || result.status !== 200) throw new Error(`Model download failed${result ? ` (HTTP ${result.status})` : ""}.`);
      const info = await this.files.getInfoAsync(partial);
      if (!info.exists || info.isDirectory || info.size !== size) {
        throw new Error("Model download is incomplete.");
      }
      await this.files.moveAsync({ from: partial, to: path });
      await this.storage.setItemAsync(MODEL_SOURCE, url);
    } catch (error) {
      await this.files.deleteAsync(partial, { idempotent: true });
      throw error;
    } finally {
      ModelStore.downloadInProgress = false;
    }
  }

  async deleteModel(): Promise<void> {
    if (ModelStore.downloadInProgress) throw new Error("Wait for the model download to finish.");
    await this.storage.deleteItemAsync(MODEL_SOURCE);
    await this.files.deleteAsync(this.modelPath(), { idempotent: true });
  }
}

const modelStore = new ModelStore();
export const getModelPath = modelStore.getModelPath.bind(modelStore);
export const downloadModel = modelStore.downloadModel.bind(modelStore);
export const deleteModel = modelStore.deleteModel.bind(modelStore);
