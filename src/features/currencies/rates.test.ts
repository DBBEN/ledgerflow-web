import { describe, expect, it } from "vitest";
import { rateOn, trimRate } from "./rates";

const rates = [
  { currency_code: "USD", rate_date: "2026-03-01", rate: "56.0000000000" },
  { currency_code: "USD", rate_date: "2026-04-01", rate: "58.1250000000" },
  { currency_code: "EUR", rate_date: "2026-03-15", rate: "61.0000000000" },
];

describe("rateOn", () => {
  it("takes the latest rate on or before the date", () => {
    expect(rateOn(rates, "USD", "2026-03-31", "PHP")).toBe("56");
    expect(rateOn(rates, "USD", "2026-04-01", "PHP")).toBe("58.125");
    expect(rateOn(rates, "USD", "2026-02-28", "PHP")).toBeNull();
    expect(rateOn(rates, "EUR", "2026-03-14", "PHP")).toBeNull();
  });

  it("is 1 for the base currency", () => {
    expect(rateOn(rates, "PHP", "2026-01-01", "PHP")).toBe("1");
  });

  it("trims trailing zeros", () => {
    expect(trimRate("56.1234000000")).toBe("56.1234");
    expect(trimRate("1.0000000000")).toBe("1");
    expect(trimRate("58")).toBe("58");
  });
});
