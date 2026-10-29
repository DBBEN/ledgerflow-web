import { describe, expect, it } from "vitest";
import { equals, formatMoney, isMoneyString, round, sum, toAmountString, toBase, toDecimal } from ".";

describe("money", () => {
  it("adds decimals exactly where floats drift", () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(sum(["0.1", "0.2"]).toString()).toBe("0.3");
    expect(sum(["1234.56", "0.01", "-0.57"]).toFixed(2)).toBe("1234.00");
  });

  it("rounds half up to the currency scale", () => {
    expect(round("1.005").toFixed(2)).toBe("1.01");
    expect(round("-1.005").toFixed(2)).toBe("-1.01");
    expect(toAmountString("12")).toBe("12.00");
  });

  it("validates money strings", () => {
    expect(isMoneyString("1,234.50")).toBe(true);
    expect(isMoneyString("10.005")).toBe(false);
    expect(isMoneyString("10.005", 4)).toBe(true);
    expect(isMoneyString("abc")).toBe(false);
    expect(isMoneyString("1e5")).toBe(false);
  });

  it("formats with grouping and currency symbol", () => {
    expect(formatMoney("1234567.891")).toBe("₱1,234,567.89");
    expect(formatMoney("-5000")).toBe("-₱5,000.00");
    expect(formatMoney("0", "USD")).toBe("$0.00");
    expect(formatMoney(toDecimal(0).neg())).toBe("₱0.00");
    expect(formatMoney("1500", "PHP", { symbol: false })).toBe("1,500.00");
  });

  it("handles amounts beyond float precision", () => {
    expect(sum(["99999999999999.9999", "0.0001"]).toFixed(4)).toBe("100000000000000.0000");
    expect(equals("100.10", "100.1")).toBe(true);
  });
});

describe("formatCompactMoney", () => {
  it("abbreviates thousands and millions", async () => {
    const { formatCompactMoney } = await import(".");
    expect(formatCompactMoney("50000")).toBe("₱50K");
    expect(formatCompactMoney("1234567")).toBe("₱1.2M");
    expect(formatCompactMoney("-3500")).toBe("-₱3.5K");
    expect(formatCompactMoney("250000")).toBe("₱250K");
    expect(formatCompactMoney("0")).toBe("₱0");
    expect(formatCompactMoney("950.40")).toBe("₱950");
  });

  it("converts to the base currency like the database (round(amount × rate, 2))", () => {
    expect(toBase("333.33", "56.1234").toFixed(2)).toBe("18707.61");
    expect(toBase("40", "56.1234").toFixed(2)).toBe("2244.94");
    expect(toBase("1000", "1").toFixed(2)).toBe("1000.00");
  });
});
