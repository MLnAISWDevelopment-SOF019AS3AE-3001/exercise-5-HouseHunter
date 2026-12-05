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

export function validateInput(value: unknown): PredictionInput {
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

export function validateUrl(value: string): string {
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

export async function predict(
  connection: Connection,
  input: PredictionInput,
  signal?: AbortSignal,
): Promise<Prediction> {
  const payload = validateInput(input);
  const url = validateUrl(connection.url);
  if (!connection.courseKey.trim()) throw new Error("Add your course key in Settings.");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort);
  if (signal?.aborted) controller.abort();
  try {
    const response = await fetch(`${url}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Course-Key": connection.courseKey },
      body: JSON.stringify(payload),
      signal: controller.signal,
      redirect: "error",
    });
    if (response.status === 401) throw new Error("The course key was rejected. Check Settings.");
    if (!response.ok) throw new Error(`Prediction service returned HTTP ${response.status}.`);
    const result: unknown = await response.json();
    if (!result || typeof result !== "object") throw new Error("Prediction service returned an invalid response.");
    const data = result as Record<string, unknown>;
    if (
      typeof data.predicted_price_eur_m2 !== "number" ||
      !Number.isFinite(data.predicted_price_eur_m2) ||
      data.unit !== "EUR/m2" ||
      data.Vuosi !== payload.Vuosi ||
      typeof data.Postinumero !== "string" ||
      !data.Postinumero.startsWith(payload.Postinumero) ||
      data.Talotyyppi !== payload.Talotyyppi
    ) {
      throw new Error("Prediction service returned an invalid response.");
    }
    return {
      ...payload,
      predicted_price_eur_m2: data.predicted_price_eur_m2,
      unit: "EUR/m2",
    };
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(signal?.aborted ? "Request cancelled." : "Prediction request timed out.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}

export function formatPrediction(result: Prediction): string {
  return `Estimated price: ${result.predicted_price_eur_m2.toLocaleString("en-GB", { maximumFractionDigits: 2 })} EUR/m²\n${result.Postinumero} · ${result.Vuosi} · ${result.Talotyyppi}\nEstimate per square metre, not a total property price.`;
}
