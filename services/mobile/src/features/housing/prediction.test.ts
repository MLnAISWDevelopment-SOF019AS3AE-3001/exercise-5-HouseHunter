import { describe, expect, test } from "bun:test";
import {
  PredictionError,
  requestAgentConversation,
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

  test("gives helpful guidance when access credentials are rejected", async () => {
    const fetcher: typeof fetch = async () =>
      Response.json({ detail: "Course password required." }, { status: 401 });

    await expect(
      requestHousingPrediction(
        "https://agent.example.org",
        "wrong-password",
        intent,
        fetcher,
      ),
    ).rejects.toThrow(
      "Your course password wasn't accepted. Check it in Settings and try again.",
    );
  });

  test("rejects malformed or insecure agent URLs", () => {
    expect(() => validateAgentUrl("not a url")).toThrow(PredictionError);
    expect(() => validateAgentUrl("http://agent.example.org")).toThrow(
      "starts with https://",
    );
  });
});

test("requests and reads the MCP-backed agent conversation", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const fetcher: typeof fetch = async (input, init) => {
    requestUrl = String(input);
    requestInit = init;
    return new Response(
      'event: delta\ndata: {"text":"The estimated monthly payment is 1055.67 EUR."}\n\n' +
        'event: done\ndata: {"answer":"The estimated monthly payment is 1055.67 EUR.","trace":[]}\n\n',
      {
        status: 200,
        headers: { "content-type": "text/event-stream" },
      },
    );
  };

  const answer = await requestAgentConversation(
    "https://agent.example.org",
    "course-password",
    "Calculate an indicative mortgage payment.",
    fetcher,
  );

  expect(requestUrl).toBe("https://agent.example.org/chat/query");
  expect(requestInit?.headers).toEqual({
    "content-type": "application/json",
    "x-course-password": "course-password",
  });
  expect(answer).toBe("The estimated monthly payment is 1055.67 EUR.");
});
