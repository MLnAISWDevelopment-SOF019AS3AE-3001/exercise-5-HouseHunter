import * as FileSystem from "expo-file-system/legacy";
import * as SecureStore from "expo-secure-store";
import { DEFAULT_MODEL_URL } from "./settings";

const MODEL_SOURCE = "househunter.modelSource";
const MODEL_SIZE = 3349516256;
let downloadInProgress = false;

function modelPath(): string {
  if (!FileSystem.documentDirectory) throw new Error("Model storage is unavailable.");
  return `${FileSystem.documentDirectory}housing-model.gguf`;
}

export async function getModelPath(source: string): Promise<string | null> {
  const saved = await SecureStore.getItemAsync(MODEL_SOURCE);
  if (saved !== source) return null;
  const info = await FileSystem.getInfoAsync(modelPath());
  if (!info.exists || info.isDirectory || info.size === 0) return null;
  if (source === DEFAULT_MODEL_URL && info.size !== MODEL_SIZE) return null;
  return info.uri;
}

export async function downloadModel(
  source: string,
  onProgress: (progress: number | null) => void,
): Promise<void> {
  if (downloadInProgress) throw new Error("A model download is already in progress.");
  const path = modelPath();
  const partial = `${path}.partial`;
  downloadInProgress = true;
  try {
    await SecureStore.deleteItemAsync(MODEL_SOURCE);
    await FileSystem.deleteAsync(path, { idempotent: true });
    await FileSystem.deleteAsync(partial, { idempotent: true });
    const task = FileSystem.createDownloadResumable(source, partial, {}, ({ totalBytesWritten, totalBytesExpectedToWrite }) => {
      onProgress(totalBytesExpectedToWrite > 0 ? totalBytesWritten / totalBytesExpectedToWrite : null);
    });
    const result = await task.downloadAsync();
    if (!result || result.status !== 200) throw new Error(`Model download failed${result ? ` (HTTP ${result.status})` : ""}.`);
    const info = await FileSystem.getInfoAsync(partial);
    if (!info.exists || info.isDirectory || info.size === 0 || (source === DEFAULT_MODEL_URL && info.size !== MODEL_SIZE)) {
      throw new Error("Model download is incomplete.");
    }
    await FileSystem.moveAsync({ from: partial, to: path });
    await SecureStore.setItemAsync(MODEL_SOURCE, source);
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
