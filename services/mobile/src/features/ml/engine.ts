import { requireNativeModule } from "expo";

import type { HouseHunterLocalLLMModule } from "../../../modules/househunter-mlx/src";

export type LocalInferenceEngine = HouseHunterLocalLLMModule;

export const localInference: LocalInferenceEngine =
  requireNativeModule<HouseHunterLocalLLMModule>("HouseHunterLocalLLM");
