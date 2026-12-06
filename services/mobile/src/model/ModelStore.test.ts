import { beforeEach, expect, mock, test } from "bun:test";

const source = "https://models.example/model.gguf";
let savedSource: string | null = source;
let fileSize = 1234;
let downloadedFrom = "";
let holdDownload: Promise<void> | null = null;
let downloadStarted: (() => void) | undefined;

mock.module("expo-secure-store", () => ({
  getItemAsync: async () => savedSource,
  setItemAsync: async (_key: string, value: string) => { savedSource = value; },
  deleteItemAsync: async () => { savedSource = null; },
}));
mock.module("expo-file-system/legacy", () => ({
  documentDirectory: "file:///documents/",
  getInfoAsync: async (uri: string) => ({ exists: true, isDirectory: false, size: fileSize, uri }),
  deleteAsync: async () => {},
  moveAsync: async () => {},
  createDownloadResumable: (url: string) => {
    downloadedFrom = url;
    return { downloadAsync: async () => {
      downloadStarted?.();
      await holdDownload;
      return { status: 200 };
    } };
  },
}));

const { downloadModel, getModelPath, default: ModelStore } = await import("./ModelStore");
beforeEach(() => {
  process.env.EXPO_PUBLIC_MODEL_URL = source;
  process.env.EXPO_PUBLIC_MODEL_SIZE_BYTES = "1234";
  savedSource = source;
  fileSize = 1234;
  downloadedFrom = "";
  holdDownload = null;
  downloadStarted = undefined;
});

test("shares the download lock across instances and compatibility exports", async () => {
  let release: (() => void) | undefined;
  holdDownload = new Promise<void>((resolve) => { release = resolve; });
  const started = new Promise<void>((resolve) => { downloadStarted = resolve; });
  const pending = new ModelStore().downloadModel(() => {});
  await started;
  try {
    await expect(downloadModel(() => {})).rejects.toThrow("already in progress");
    await expect(new ModelStore().deleteModel()).rejects.toThrow("Wait for the model download");
  } finally {
    release?.();
    await pending;
  }
  await new ModelStore().deleteModel();
  expect(savedSource).toBeNull();
});

test("recognizes an existing model only when its source and size match the project configuration", async () => {
  expect(await new ModelStore().getModelPath()).toBe("file:///documents/housing-model.gguf");
  savedSource = "https://old.example/model.gguf";
  expect(await getModelPath()).toBeNull();
  savedSource = source;
  fileSize = 1233;
  expect(await getModelPath()).toBeNull();
});

test("downloads the configured source and rejects an incomplete file", async () => {
  await downloadModel(() => {});
  expect(downloadedFrom).toBe(source);
  expect(savedSource).toBe(source);
  fileSize = 1233;
  await expect(downloadModel(() => {})).rejects.toThrow("incomplete");
  expect(savedSource).toBeNull();
});
