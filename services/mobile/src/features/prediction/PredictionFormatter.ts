import type { Prediction } from "./PredictionValidator";

export default class PredictionFormatter {
  format(result: Prediction): string {
    return `Estimated price: ${result.predicted_price_eur_m2.toLocaleString("en-GB", { maximumFractionDigits: 2 })} EUR/m²\n${result.Postinumero} · ${result.Vuosi} · ${result.Talotyyppi}\nEstimate per square metre, not a total property price.`;
  }
}

const formatter = new PredictionFormatter();
export const formatPrediction = formatter.format.bind(formatter);
