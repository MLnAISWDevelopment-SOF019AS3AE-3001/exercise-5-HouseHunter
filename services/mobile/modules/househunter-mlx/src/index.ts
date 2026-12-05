import {
  requireNativeModule,
  type EventSubscription,
} from "expo";

export type ModelDownloadProgressEvent = {
  fractionCompleted: number;
};

export type LocalGenerationTextEvent = {
  text: string;
};

export type LocalModelInfo = {
  name: string;
  backend: string;
  quantization: string;
  downloadSize: string;
};

export interface HouseHunterLocalLLMModule {
  getModelInfo(): Promise<LocalModelInfo>;
  loadModel(): Promise<boolean>;
  generate(prompt: string): Promise<string>;
  stream(prompt: string): Promise<string>;
  addListener(
    eventName: "onDownloadProgress",
    listener: (event: ModelDownloadProgressEvent) => void,
  ): EventSubscription;
  addListener(
    eventName: "onGenerationText",
    listener: (event: LocalGenerationTextEvent) => void,
  ): EventSubscription;
}

const nativeModule =
  requireNativeModule<HouseHunterLocalLLMModule>("HouseHunterLocalLLM");

export const loadModel = (): Promise<boolean> => nativeModule.loadModel();
export const generate = (prompt: string): Promise<string> =>
  nativeModule.generate(prompt);
export const stream = (prompt: string): Promise<string> =>
  nativeModule.stream(prompt);
