import { describe, expect, test } from "bun:test";
import {
  EMPTY_HOUSING_INTENT,
  getMissingHousingPrompt,
  mergeHousingIntent,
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
  ).toContain("housing type");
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
  expect(getMissingHousingPrompt(updated)).toContain("outside the supported range");
});
