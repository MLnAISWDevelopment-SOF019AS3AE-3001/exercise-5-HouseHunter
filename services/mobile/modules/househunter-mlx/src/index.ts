import {
  requireNativeModule,
  type EventSubscription,
} from "expo";

export type ModelDownloadProgressEvent = {
  fractionCompleted: number;
};

export interface HouseHunterMLXModule {
  loadModel(): Promise<boolean>;
  generate(prompt: string): Promise<string>;
  addListener(
    eventName: "onDownloadProgress",
    listener: (event: ModelDownloadProgressEvent) => void,
  ): EventSubscription;
}

const nativeModule =
  requireNativeModule<HouseHunterMLXModule>("HouseHunterMLX");

export const loadModel = (): Promise<boolean> => nativeModule.loadModel();
export const generate = (prompt: string): Promise<string> =>
  nativeModule.generate(prompt);
