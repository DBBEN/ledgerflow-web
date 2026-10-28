import { describe, expect, it } from "vitest";
import { fractionToPercent, onboardingSchema, percentToFraction, slugify, type OnboardingInput } from "./schemas";

const base: OnboardingInput = {
  name: "Bayani Trading",
  slug: "bayani-trading",
  registeredName: "Bayani Trading Corp.",
  tin: "201-555-101",
  branchCode: "000",
  businessStyle: "",
  address: { line1: "", city: "", province: "", postalCode: "" },
  registrationType: "vat_registered",
  vatRate: "12",
  percentageTaxEnabled: false,
  percentageTaxRate: "3",
  withholdingEnabled: false,
  pricesIncludeTax: false,
  fiscalYearStartMonth: 1,
  booksStartDate: "2026-01-01",
};

describe("onboarding schema", () => {
  it("accepts a VAT-registered business", () => {
    expect(onboardingSchema.safeParse(base).success).toBe(true);
  });

  it("requires a VAT rate when VAT-registered", () => {
    const result = onboardingSchema.safeParse({ ...base, vatRate: "" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["vatRate"]);
  });

  it("requires a percentage tax rate only when non-VAT with percentage tax on", () => {
    expect(onboardingSchema.safeParse({ ...base, registrationType: "non_vat", vatRate: "" }).success).toBe(true);
    expect(
      onboardingSchema.safeParse({ ...base, registrationType: "non_vat", percentageTaxEnabled: true, percentageTaxRate: "" }).success,
    ).toBe(false);
  });

  it("rejects malformed TINs and slugs", () => {
    expect(onboardingSchema.safeParse({ ...base, tin: "12345" }).success).toBe(false);
    expect(onboardingSchema.safeParse({ ...base, slug: "Bad Slug" }).success).toBe(false);
  });
});

describe("helpers", () => {
  it("slugifies business names", () => {
    expect(slugify("Señora Café & Bakery, Inc.")).toBe("senora-cafe-bakery-inc");
  });

  it("converts between percent and fraction without floats", () => {
    expect(percentToFraction("12")).toBe("0.12");
    expect(percentToFraction("0.5")).toBe("0.005");
    expect(fractionToPercent("0.120000")).toBe("12");
    expect(fractionToPercent(null)).toBe("");
  });
});
