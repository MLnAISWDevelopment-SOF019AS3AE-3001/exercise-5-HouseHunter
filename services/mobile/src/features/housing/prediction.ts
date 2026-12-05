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
    throw new PredictionError("Enter the full service website address.");
  }
  if (url.protocol !== "https:") {
    throw new PredictionError(
      "Use the secure website address that starts with https://.",
    );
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
      "Please provide the year, Helsinki postal code, and home type before requesting an estimate.",
    );
  }

  const baseUrl = validateAgentUrl(agentUrl);
  if (!coursePassword.trim()) {
    throw new PredictionError(
      "Add your course access password in Settings before requesting an estimate.",
    );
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
      "We couldn't connect to the estimate service. Check your internet connection and service address, then try again.",
    );
  }

  if (!response.ok) {
    const message =
      response.status === 401 || response.status === 403
        ? "Your course password wasn't accepted. Check it in Settings and try again."
        : response.status === 429
          ? "The estimate service is busy right now. Please try again in a moment."
          : response.status >= 500
            ? "The estimate service is temporarily unavailable. Please try again later."
            : "We couldn't complete the estimate. Please check the home details and try again.";
    throw new PredictionError(
      message,
    );
  }

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new PredictionError(
      "We couldn't read the estimate just now. Please try again.",
    );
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
      "We couldn't read the estimate just now. Please try again.",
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
