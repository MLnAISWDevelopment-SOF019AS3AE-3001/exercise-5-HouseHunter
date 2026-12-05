import { requireNativeModule } from "expo";

export interface HouseHunterMLXModule {
  loadModel(): Promise<boolean>;
  generate(prompt: string): Promise<string>;
}

const nativeModule =
  requireNativeModule<HouseHunterMLXModule>("HouseHunterMLX");

export const loadModel = (): Promise<boolean> => nativeModule.loadModel();
export const generate = (prompt: string): Promise<string> =>
  nativeModule.generate(prompt);
