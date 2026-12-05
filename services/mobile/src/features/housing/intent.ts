export const SUPPORTED_HOUSING_TYPES = [
  "Kerrostalo yksiöt",
  "Kerrostalo kaksiot",
  "Kerrostalo kolmiot+",
  "Rivitalot yhteensä",
] as const;

export type HousingType = (typeof SUPPORTED_HOUSING_TYPES)[number];

export type HousingIntent = {
  inScope: boolean;
  year: number | null;
  postalCode: string | null;
  housingType: HousingType | null;
  invalidFields: ("year" | "postalCode" | "housingType")[];
};

export const EMPTY_HOUSING_INTENT: HousingIntent = {
  inScope: true,
  year: null,
  postalCode: null,
  housingType: null,
  invalidFields: [],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseModelIntent(raw: string): HousingIntent | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;

  let value: unknown;
  try {
    value = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!isRecord(value) || typeof value.in_scope !== "boolean") return null;

  const rawYear = value.year;
  const yearValue =
    typeof rawYear === "number"
      ? rawYear
      : typeof rawYear === "string" && /^\d{4}$/.test(rawYear)
        ? Number(rawYear)
        : null;
  const year =
    yearValue !== null &&
    Number.isInteger(yearValue) &&
    yearValue >= 2015 &&
    yearValue <= 2025
      ? yearValue
      : null;
  const invalidFields: HousingIntent["invalidFields"] = [];
  if (rawYear !== null && rawYear !== undefined && year === null) {
    invalidFields.push("year");
  }

  const postalCode =
    typeof value.postal_code === "string" &&
    /^\d{5}$/.test(value.postal_code)
      ? value.postal_code
      : null;
  if (
    value.postal_code !== null &&
    value.postal_code !== undefined &&
    postalCode === null
  ) {
    invalidFields.push("postalCode");
  }

  const housingType = SUPPORTED_HOUSING_TYPES.find(
    (type) => type === value.housing_type,
  ) ?? null;
  if (
    value.housing_type !== null &&
    value.housing_type !== undefined &&
    housingType === null
  ) {
    invalidFields.push("housingType");
  }

  return { inScope: value.in_scope, year, postalCode, housingType, invalidFields };
}

export function mergeHousingIntent(
  current: HousingIntent,
  next: HousingIntent,
): HousingIntent {
  return {
    inScope: next.inScope,
    year: next.invalidFields.includes("year")
      ? null
      : (next.year ?? current.year),
    postalCode: next.invalidFields.includes("postalCode")
      ? null
      : (next.postalCode ?? current.postalCode),
    housingType: next.invalidFields.includes("housingType")
      ? null
      : (next.housingType ?? current.housingType),
    invalidFields: next.invalidFields,
  };
}

export function getMissingHousingPrompt(intent: HousingIntent): string | null {
  if (intent.invalidFields.includes("year")) {
    return "I can estimate years from 2015 to 2025. Which year should I use?";
  }
  if (intent.year === null) {
    return "What year are you interested in? I can estimate 2015–2025.";
  }
  if (intent.invalidFields.includes("postalCode")) {
    return "That postal code doesn't look right. Please enter a 5-digit Helsinki postal code.";
  }
  if (intent.postalCode === null) {
    return "What is the Helsinki postal code? Please enter the 5-digit code.";
  }
  if (intent.invalidFields.includes("housingType")) {
    return `I can't estimate that home type yet. Choose one: ${SUPPORTED_HOUSING_TYPES.join(", ")}.`;
  }
  if (intent.housingType === null) {
    return `What kind of home are you interested in? Choose one: ${SUPPORTED_HOUSING_TYPES.join(", ")}.`;
  }
  return null;
}

export function buildIntentPrompt(
  userMessage: string,
  current: HousingIntent,
): string {
  return `You are a private slot extractor for Helsinki housing price estimates. Extract only values explicitly supplied by the user. Do not guess missing values, invent prices, or write conversational prose.
Return exactly one JSON object with keys "in_scope" (boolean), "year" (integer or null), "postal_code" (string or null), and "housing_type" (string or null).
"in_scope" is true only for a request for a Helsinki housing price per square metre. For other requests set it to false.
"year" must be from 2015 through 2025. "postal_code" must be a five-digit Helsinki postal code. "housing_type" must be exactly one of: ${SUPPORTED_HOUSING_TYPES.join("; ")}.
Keep existing values unless the user explicitly changes them. Current values: ${JSON.stringify(
    {
      year: current.year,
      postal_code: current.postalCode,
      housing_type: current.housingType,
    },
  )}
User message: ${JSON.stringify(userMessage)}`;
}
