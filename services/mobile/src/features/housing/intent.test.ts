import { describe, expect, test } from "bun:test";
import {
  EMPTY_HOUSING_INTENT,
  buildConversationPrompt,
  getMissingHousingPrompt,
  mergeHousingIntent,
  parseModelConversation,
  parseModelIntent,
} from "./intent";

describe("parseModelIntent", () => {
  test("extracts a complete supported request from model JSON", () => {
    expect(
      parseModelIntent(
        '```json\n{"in_scope":true,"year":"2025","postal_code":"00100","housing_type":"Kerrostalo yksiöt"}\n```',
      ),
    ).toEqual({
      inScope: true,
      year: 2025,
      postalCode: "00100",
      housingType: "Kerrostalo yksiöt",
      invalidFields: [],
    });
  });

  test("does not accept out-of-range or unsupported fields", () => {
    expect(
      parseModelIntent(
        '{"in_scope":true,"year":2026,"postal_code":"0010","housing_type":"Detached homes"}',
      ),
    ).toEqual({
      inScope: true,
      year: null,
      postalCode: null,
      housingType: null,
      invalidFields: ["year", "postalCode", "housingType"],
    });
  });

  test("rejects malformed or incomplete JSON", () => {
    expect(parseModelIntent("not JSON")).toBeNull();
    expect(parseModelIntent('{"year": 2025}')).toBeNull();
  });
});

test("the next assistant prompt asks only for the first missing field", () => {
  expect(getMissingHousingPrompt(EMPTY_HOUSING_INTENT)).toContain("2015–2025");
  expect(
    getMissingHousingPrompt({
      inScope: true,
      year: 2025,
      postalCode: "00100",
      housingType: null,
      invalidFields: [],
    }),
  ).toContain("kind of home");
});

test("a later turn can fill a missing value without losing captured values", () => {
  expect(
    mergeHousingIntent(
      {
        inScope: true,
        year: 2025,
        postalCode: "00100",
        housingType: null,
        invalidFields: [],
      },
      {
        inScope: true,
        year: null,
        postalCode: null,
        housingType: "Kerrostalo yksiöt",
        invalidFields: [],
      },
    ),
  ).toEqual({
    inScope: true,
    year: 2025,
    postalCode: "00100",
    housingType: "Kerrostalo yksiöt",
    invalidFields: [],
  });
});

test("a direct follow-up remains in scope even when the extractor sets in_scope false", () => {
  expect(
    mergeHousingIntent(
      {
        inScope: true,
        year: null,
        postalCode: "00100",
        housingType: "Kerrostalo yksiöt",
        invalidFields: [],
      },
      {
        inScope: false,
        year: 2025,
        postalCode: null,
        housingType: null,
        invalidFields: [],
      },
    ),
  ).toEqual({
    inScope: true,
    year: 2025,
    postalCode: "00100",
    housingType: "Kerrostalo yksiöt",
    invalidFields: [],
  });
});

test("an unrelated follow-up stays out of scope and supplies no slot", () => {
  expect(
    mergeHousingIntent(
      {
        inScope: true,
        year: 2025,
        postalCode: "00100",
        housingType: null,
        invalidFields: [],
      },
      {
        inScope: false,
        year: null,
        postalCode: null,
        housingType: null,
        invalidFields: [],
      },
    ).inScope,
  ).toBe(false);
});

test("an explicitly unsupported year clears an earlier year instead of predicting with it", () => {
  const updated = mergeHousingIntent(
    {
      inScope: true,
      year: 2025,
      postalCode: "00100",
      housingType: "Kerrostalo yksiöt",
      invalidFields: [],
    },
    {
      inScope: true,
      year: null,
      postalCode: null,
      housingType: null,
      invalidFields: ["year"],
    },
  );
  expect(updated.year).toBeNull();
  expect(getMissingHousingPrompt(updated)).toContain("2015 to 2025");
});

test("parses the local model's conversational answer with its extracted intent", () => {
  expect(
    parseModelConversation(
      '{"in_scope":true,"year":2025,"postal_code":null,"housing_type":"Kerrostalo kaksiot","answer":"What Helsinki postal code should I use?"}',
    ),
  ).toEqual({
    intent: {
      inScope: true,
      year: 2025,
      postalCode: null,
      housingType: "Kerrostalo kaksiot",
      invalidFields: [],
    },
    answer: "What Helsinki postal code should I use?",
    requestType: "other",
    mortgage: {
      purchasePrice: null,
      downPayment: null,
      annualInterestRate: null,
      termYears: null,
    },
  });
});

test("conversation prompt includes scope, history, and current slot state", () => {
  const prompt = buildConversationPrompt(
    "00100",
    {
      inScope: true,
      year: 2025,
      postalCode: null,
      housingType: "Kerrostalo yksiöt",
      invalidFields: [],
    },
    [
      { role: "assistant", text: "What postal code should I use?" },
      { role: "user", text: "00100" },
    ],
  );

  expect(prompt).toContain("Politely decline requests outside");
  expect(prompt).toContain("mortgage-payment calculations");
  expect(prompt).toContain('"postal_code":null');
  expect(prompt).toContain("Recent conversation");
  expect(prompt).toContain('"answer"');
});
