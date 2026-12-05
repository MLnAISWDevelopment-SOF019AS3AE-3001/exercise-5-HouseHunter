import { describe, expect, test } from "bun:test";
import {
  PredictionError,
  requestHousingPrediction,
  validateAgentUrl,
} from "./prediction";
import type { HousingIntent } from "./intent";

const intent: HousingIntent = {
  inScope: true,
  year: 2025,
  postalCode: "00100",
  housingType: "Kerrostalo yksiöt",
  invalidFields: [],
};

describe("requestHousingPrediction", () => {
  test("sends the existing contract and never includes the model API key", async () => {
    let requestUrl = "";
    let requestInit: RequestInit | undefined;
    const fetcher: typeof fetch = async (input, init) => {
      requestUrl = String(input);
      requestInit = init;
      return Response.json({
        Vuosi: 2025,
        Postinumero: "00100 Helsinki keskusta",
        Talotyyppi: "Kerrostalo yksiöt",
        predicted_price_eur_m2: 8123.45,
        unit: "EUR/m2",
      });
    };

    const result = await requestHousingPrediction(
      "https://agent.example.org/",
      "user-entered-password",
      intent,
      fetcher,
    );

    expect(requestUrl).toBe("https://agent.example.org/chat/predict");
    expect(requestInit?.headers).toEqual({
      "content-type": "application/json",
      "x-course-password": "user-entered-password",
    });
    expect(requestInit?.body).toBe(
      JSON.stringify({
        Vuosi: 2025,
        Postinumero: "00100",
        Talotyyppi: "Kerrostalo yksiöt",
      }),
    );
    expect(result.predicted_price_eur_m2).toBe(8123.45);
  });

  test("surfaces rejected access credentials", async () => {
    const fetcher: typeof fetch = async () =>
      Response.json({ detail: "Course password required." }, { status: 401 });

    await expect(
      requestHousingPrediction(
        "https://agent.example.org",
        "wrong-password",
        intent,
        fetcher,
      ),
    ).rejects.toThrow("Course password required.");
  });

  test("rejects malformed or insecure agent URLs", () => {
    expect(() => validateAgentUrl("not a url")).toThrow(PredictionError);
    expect(() => validateAgentUrl("http://agent.example.org")).toThrow(
      "must use HTTPS",
    );
  });
});
