import { validateInput, validateUrl } from "./PredictionValidator";
import type { Connection, Prediction, PredictionInput } from "./PredictionValidator";

export default class PredictionClient {
  constructor(private readonly fetcher: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> = (input, init) => fetch(input, init)) {}

  async predict(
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
      const response = await this.fetcher(`${url}/predict`, {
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
}

const client = new PredictionClient();
export const predict = client.predict.bind(client);
