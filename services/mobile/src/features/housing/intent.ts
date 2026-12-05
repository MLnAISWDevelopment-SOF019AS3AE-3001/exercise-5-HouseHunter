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

export type ConversationExtraction = {
  intent: HousingIntent;
  answer: string | null;
  requestType: "housing" | "mortgage" | "other";
  mortgage: MortgageIntent;
};

export type MortgageIntent = {
  purchasePrice: number | null;
  downPayment: number | null;
  annualInterestRate: number | null;
  termYears: number | null;
};

export const EMPTY_MORTGAGE_INTENT: MortgageIntent = {
  purchasePrice: null,
  downPayment: null,
  annualInterestRate: null,
  termYears: null,
};

export function mergeMortgageIntent(
  current: MortgageIntent,
  next: MortgageIntent,
): MortgageIntent {
  return {
    purchasePrice: next.purchasePrice ?? current.purchasePrice,
    downPayment: next.downPayment ?? current.downPayment,
    annualInterestRate:
      next.annualInterestRate ?? current.annualInterestRate,
    termYears: next.termYears ?? current.termYears,
  };
}

export function parseModelConversation(raw: string): ConversationExtraction | null {
  const intent = parseModelIntent(raw);
  if (!intent) return null;

  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;

  try {
    const value = JSON.parse(raw.slice(start, end + 1));
    const answer =
      typeof value.answer === "string" && value.answer.trim()
        ? value.answer.trim()
        : null;
    const requestType =
      value.request_type === "mortgage"
        ? "mortgage"
        : value.request_type === "housing"
          ? "housing"
          : "other";
    const numberOrNull = (field: unknown) =>
      typeof field === "number" && Number.isFinite(field) ? field : null;
    return {
      intent,
      answer,
      requestType,
      mortgage: {
        purchasePrice: numberOrNull(value.purchase_price_eur),
        downPayment: numberOrNull(value.down_payment_eur),
        annualInterestRate: numberOrNull(
          value.annual_interest_rate_percent,
        ),
        termYears: numberOrNull(value.term_years),
      },
    };
  } catch {
    return null;
  }
}

export function mergeHousingIntent(
  current: HousingIntent,
  next: HousingIntent,
): HousingIntent {
  const hasActiveIntent =
    current.year !== null ||
    current.postalCode !== null ||
    current.housingType !== null ||
    current.invalidFields.length > 0;
  const suppliesSlot =
    next.year !== null ||
    next.postalCode !== null ||
    next.housingType !== null ||
    next.invalidFields.length > 0;

  return {
    inScope: next.inScope || (hasActiveIntent && suppliesSlot),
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
"in_scope" is true for a Helsinki housing price request or a direct answer that supplies or changes a requested year, postal code, or housing type. For unrelated requests set it to false.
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

export type ConversationMessage = {
  role: "user" | "assistant";
  text: string;
};

export function buildConversationPrompt(
  userMessage: string,
  current: HousingIntent,
  history: ConversationMessage[],
): string {
  const recentHistory = history
    .filter((message) => message.text.trim())
    .slice(-8)
    .map((message) => ({
      role: message.role,
      text: message.text.slice(0, 500),
    }));

  return `You are a Helsinki housing-price estimation assistant.

Supported scope:
- Help with Helsinki housing-price estimates per square metre and indicative mortgage-payment calculations.
- Before predicting, collect a year (2015-2025), a 5-digit Helsinki postal code, and exactly one supported housing type: Kerrostalo yksiöt, Kerrostalo kaksiot, Kerrostalo kolmiot+, or Rivitalot yhteensä.
- For mortgage calculations, collect purchase price, down payment, annual interest rate, and loan term in years.
- Never infer or invent missing values.
- Ask only for the next missing value.
- Politely decline requests outside housing-price estimates.
- Do not calculate total property prices or provide unsupported facts.
- Explain mortgage results as illustrative and excluding fees and other housing costs.
- Historical-price comparisons, current listings, and neighborhood facts are outside your supported scope.

You must also extract values from the conversation for the app.
Return exactly one JSON object with keys:
- "in_scope" (boolean)
- "year" (integer or null)
- "postal_code" (string or null)
- "housing_type" (string or null)
- "request_type" ("housing", "mortgage", or "other")
- "purchase_price_eur" (number or null)
- "down_payment_eur" (number or null)
- "annual_interest_rate_percent" (number or null)
- "term_years" (integer or null)
- "answer" (a natural, concise conversational response to the user)

"in_scope" is true for a Helsinki housing-price request or a direct answer that supplies or changes one of the requested values.
"year" must be 2015-2025.
"postal_code" must be a 5-digit Helsinki postal code.
"housing_type" must exactly match one of the supported values.
Keep existing values unless the user explicitly changes them.

Recent conversation:
${JSON.stringify(recentHistory)}

Current values:
${JSON.stringify({
  year: current.year,
  postal_code: current.postalCode,
  housing_type: current.housingType,
})}

User message:
${JSON.stringify(userMessage)}

Write "answer" as the visible conversational reply. Do not add prose outside the JSON object.`;
}
