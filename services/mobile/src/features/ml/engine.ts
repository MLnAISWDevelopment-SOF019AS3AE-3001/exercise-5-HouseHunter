import { requireNativeModule } from "expo";

export interface LocalInferenceEngine {
  loadModel(): Promise<boolean>;
  generate(prompt: string): Promise<string>;
}

type HouseHunterMLXModule = LocalInferenceEngine;

export const localInference: LocalInferenceEngine =
  requireNativeModule<HouseHunterMLXModule>("HouseHunterMLX");
