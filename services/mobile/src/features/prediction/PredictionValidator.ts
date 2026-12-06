export const housingTypes = [
  "Kerrostalo yksiöt",
  "Kerrostalo kaksiot",
  "Kerrostalo kolmiot+",
  "Rivitalot yhteensä",
] as const;

export type HousingType = (typeof housingTypes)[number];
export type PredictionInput = {
  Vuosi: number;
  Postinumero: string;
  Talotyyppi: HousingType;
};
export type Prediction = PredictionInput & { predicted_price_eur_m2: number; unit: "EUR/m2" };
export type Connection = { url: string; courseKey: string };

export default class PredictionValidator {
  validateInput(value: unknown): PredictionInput {
    if (!value || typeof value !== "object") throw new Error("Provide all property details.");
    const input = value as Record<string, unknown>;
    if (!Number.isInteger(input.Vuosi) || Number(input.Vuosi) < 1900 || Number(input.Vuosi) > 2100) {
      throw new Error("Enter a year between 1900 and 2100.");
    }
    if (typeof input.Postinumero !== "string" || !/^\d{5}$/.test(input.Postinumero)) {
      throw new Error("Enter a five-digit Helsinki postal code.");
    }
    if (typeof input.Talotyyppi !== "string" || !housingTypes.some((type) => type === input.Talotyyppi)) {
      throw new Error("Select a supported housing type.");
    }
    return {
      Vuosi: Number(input.Vuosi),
      Postinumero: input.Postinumero,
      Talotyyppi: input.Talotyyppi as HousingType,
    };
  }

  validateUrl(value: string): string {
    let url: URL;
    try {
      url = new URL(value.trim());
    } catch {
      throw new Error("Enter a valid HTTPS API base URL.");
    }
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
      throw new Error("The API URL must use HTTPS and cannot contain credentials, a query, or a fragment.");
    }
    return url.toString().replace(/\/+$/, "");
  }
}

const validator = new PredictionValidator();
export const validateInput = validator.validateInput.bind(validator);
export const validateUrl = validator.validateUrl.bind(validator);
