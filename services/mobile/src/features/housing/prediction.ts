import {
  SUPPORTED_HOUSING_TYPES,
  type HousingIntent,
  type HousingType,
} from "./intent";

export type HousingPrediction = {
  Vuosi: number;
  Postinumero: string;
  Talotyyppi: HousingType;
  predicted_price_eur_m2: number;
  unit: "EUR/m2";
};

export class PredictionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PredictionError";
  }
}

function isHousingType(value: unknown): value is HousingType {
  return (
    typeof value === "string" &&
    SUPPORTED_HOUSING_TYPES.some((housingType) => housingType === value)
  );
}

export function validateAgentUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new PredictionError("Enter a valid HTTPS agent service URL.");
  }
  if (url.protocol !== "https:") {
    throw new PredictionError("The agent service URL must use HTTPS.");
  }
  return url.toString().replace(/\/+$/, "");
}

export async function requestHousingPrediction(
  agentUrl: string,
  coursePassword: string,
  intent: HousingIntent,
  fetcher: typeof fetch = fetch,
): Promise<HousingPrediction> {
  if (
    intent.year === null ||
    intent.postalCode === null ||
    intent.housingType === null ||
    intent.invalidFields.length > 0
  ) {
    throw new PredictionError(
      "Complete all housing fields before requesting an estimate.",
    );
  }

  const baseUrl = validateAgentUrl(agentUrl);
  if (!coursePassword.trim()) {
    throw new PredictionError("Enter the course access password in settings.");
  }

  let response: Response;
  try {
    response = await fetcher(`${baseUrl}/chat/predict`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-course-password": coursePassword,
      },
      body: JSON.stringify({
        Vuosi: intent.year,
        Postinumero: intent.postalCode,
        Talotyyppi: intent.housingType,
      }),
    });
  } catch {
    throw new PredictionError(
      "Could not reach the prediction service. Check your connection and service URL.",
    );
  }

  if (!response.ok) {
    let detail: unknown;
    try {
      const body: unknown = await response.json();
      detail =
        typeof body === "object" && body !== null && "detail" in body
          ? body.detail
          : null;
    } catch {
      detail = null;
    }
    throw new PredictionError(
      typeof detail === "string"
        ? detail
        : `The prediction service returned HTTP ${response.status}.`,
    );
  }

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new PredictionError("The prediction service returned invalid JSON.");
  }
  if (
    typeof result !== "object" ||
    result === null ||
    !("predicted_price_eur_m2" in result) ||
    !("unit" in result) ||
    !("Vuosi" in result) ||
    !("Postinumero" in result) ||
    !("Talotyyppi" in result) ||
    typeof result.predicted_price_eur_m2 !== "number" ||
    !Number.isFinite(result.predicted_price_eur_m2) ||
    result.unit !== "EUR/m2" ||
    typeof result.Vuosi !== "number" ||
    typeof result.Postinumero !== "string" ||
    !isHousingType(result.Talotyyppi) ||
    result.Vuosi !== intent.year ||
    result.Talotyyppi !== intent.housingType ||
    !new RegExp(`^${intent.postalCode}(?:\\s|$)`).test(result.Postinumero.trim())
  ) {
    throw new PredictionError(
      "The prediction service returned an invalid estimate.",
    );
  }
  return {
    Vuosi: result.Vuosi,
    Postinumero: result.Postinumero,
    Talotyyppi: result.Talotyyppi,
    predicted_price_eur_m2: result.predicted_price_eur_m2,
    unit: "EUR/m2",
  };
}
