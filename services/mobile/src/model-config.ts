import { validateUrl } from "./prediction";

export function parseModelConfig(url: string | undefined, size: string | undefined) {
  if (!url?.trim()) throw new Error("The project model URL is not configured.");
  let modelUrl: string;
  try {
    modelUrl = validateUrl(url);
  } catch {
    throw new Error("The project model URL must be a valid HTTPS URL.");
  }
  if (!size || !/^[1-9]\d*$/.test(size) || !Number.isSafeInteger(Number(size))) {
    throw new Error("The project model size must be configured as a positive byte count.");
  }
  return { url: modelUrl, size: Number(size) };
}

export function getModelConfig() {
  return parseModelConfig(
    process.env.EXPO_PUBLIC_MODEL_URL,
    process.env.EXPO_PUBLIC_MODEL_SIZE_BYTES,
  );
}
