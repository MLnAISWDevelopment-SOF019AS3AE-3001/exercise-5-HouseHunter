import { validateInput } from "../prediction/PredictionValidator";
import type { HousingType } from "../prediction/PredictionValidator";
import type { predict } from "../prediction/PredictionClient";
import type { loadSettings } from "../settings/SettingsStore";

export default class EstimateWorkflow {
  constructor(private readonly deps: { load: typeof loadSettings; request: typeof predict }) {}

  async submit(year: string, postal: string, type: HousingType | null, signal: AbortSignal, onValidated: () => void) {
    const input = validateInput({
      Vuosi: /^\d{4}$/.test(year) ? Number(year) : NaN,
      Postinumero: postal.trim(),
      Talotyyppi: type,
    });
    onValidated();
    const settings = await this.deps.load();
    return this.deps.request({ url: settings.apiUrl, courseKey: settings.courseKey }, input, signal);
  }
}
