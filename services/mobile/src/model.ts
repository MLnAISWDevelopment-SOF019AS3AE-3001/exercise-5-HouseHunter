import * as FileSystem from "expo-file-system/legacy";
import * as SecureStore from "expo-secure-store";
import { getModelConfig } from "./model-config";

const MODEL_SOURCE = "househunter.modelSource";
let downloadInProgress = false;

function modelPath(): string {
  if (!FileSystem.documentDirectory) throw new Error("Model storage is unavailable.");
  return `${FileSystem.documentDirectory}housing-model.gguf`;
}

export async function getModelPath(): Promise<string | null> {
  const { url, size } = getModelConfig();
  const saved = await SecureStore.getItemAsync(MODEL_SOURCE);
  if (saved !== url) return null;
  const info = await FileSystem.getInfoAsync(modelPath());
  if (!info.exists || info.isDirectory || info.size !== size) return null;
  return info.uri;
}

export async function downloadModel(
  onProgress: (progress: number | null) => void,
): Promise<void> {
  if (downloadInProgress) throw new Error("A model download is already in progress.");
  const { url, size } = getModelConfig();
  const path = modelPath();
  const partial = `${path}.partial`;
  downloadInProgress = true;
  try {
    await SecureStore.deleteItemAsync(MODEL_SOURCE);
    await FileSystem.deleteAsync(path, { idempotent: true });
    await FileSystem.deleteAsync(partial, { idempotent: true });
    const task = FileSystem.createDownloadResumable(url, partial, {}, ({ totalBytesWritten, totalBytesExpectedToWrite }) => {
      onProgress(totalBytesExpectedToWrite > 0 ? totalBytesWritten / totalBytesExpectedToWrite : null);
    });
    const result = await task.downloadAsync();
    if (!result || result.status !== 200) throw new Error(`Model download failed${result ? ` (HTTP ${result.status})` : ""}.`);
    const info = await FileSystem.getInfoAsync(partial);
    if (!info.exists || info.isDirectory || info.size !== size) {
      throw new Error("Model download is incomplete.");
    }
    await FileSystem.moveAsync({ from: partial, to: path });
    await SecureStore.setItemAsync(MODEL_SOURCE, url);
  } catch (error) {
    await FileSystem.deleteAsync(partial, { idempotent: true });
    throw error;
  } finally {
    downloadInProgress = false;
  }
}

export async function deleteModel(): Promise<void> {
  if (downloadInProgress) throw new Error("Wait for the model download to finish.");
  await SecureStore.deleteItemAsync(MODEL_SOURCE);
  await FileSystem.deleteAsync(modelPath(), { idempotent: true });
}
