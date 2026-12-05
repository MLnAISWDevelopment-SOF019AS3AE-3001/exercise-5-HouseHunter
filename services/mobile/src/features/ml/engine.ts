import { requireNativeModule } from "expo";

import type { HouseHunterMLXModule } from "../../../modules/househunter-mlx/src";

export type LocalInferenceEngine = HouseHunterMLXModule;

export const localInference: LocalInferenceEngine =
  requireNativeModule<HouseHunterMLXModule>("HouseHunterMLX");
