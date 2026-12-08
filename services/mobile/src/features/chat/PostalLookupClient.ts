import { validateUrl } from "../prediction/PredictionValidator";
import type { Connection } from "../prediction/PredictionValidator";

export type PostalMatch = { postal_code: string; label: string };

export default class PostalLookupClient {
  constructor(private readonly fetcher: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> = (input, init) => fetch(input, init)) {}

  async lookup(connection: Connection, area: string, signal?: AbortSignal): Promise<PostalMatch[]> {
    if (!connection.url.trim()) throw new Error("Add the MCP lookup URL in Settings.");
    const url = validateUrl(connection.url);
    if (!connection.courseKey.trim()) throw new Error("Add your course key in Settings.");
    if (!area.trim()) throw new Error("Provide an area name.");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    const abort = () => controller.abort();
    signal?.addEventListener("abort", abort);
    if (signal?.aborted) controller.abort();
    try {
      const response = await this.fetcher(`${url}/mobile/postal-codes/lookup`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Course-Key": connection.courseKey },
        body: JSON.stringify({ area: area.trim() }),
        signal: controller.signal,
        redirect: "error",
      });
      if (response.status === 401) throw new Error("The course key was rejected. Check Settings.");
      if (!response.ok) throw new Error(`Postal lookup service returned HTTP ${response.status}.`);
      const result: unknown = await response.json();
      if (!result || typeof result !== "object" || !("matches" in result) || !Array.isArray(result.matches)) {
        throw new Error("Postal lookup service returned an invalid response.");
      }
      return result.matches.map((item: unknown) => {
        if (!item || typeof item !== "object" || !("postal_code" in item) || !("label" in item)
          || typeof item.postal_code !== "string" || !/^\d{5}$/.test(item.postal_code)
          || typeof item.label !== "string" || !item.label.startsWith(item.postal_code)) {
          throw new Error("Postal lookup service returned an invalid response.");
        }
        return { postal_code: item.postal_code, label: item.label };
      });
    } catch (error) {
      if (controller.signal.aborted) {
        throw new Error(signal?.aborted ? "Request cancelled." : "Postal lookup timed out.");
      }
      throw error;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
    }
  }
}

const client = new PostalLookupClient();
export const lookupPostalCodes = client.lookup.bind(client);
