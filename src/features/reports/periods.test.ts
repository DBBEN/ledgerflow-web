import { describe, expect, it } from "vitest";
import { addYears, fiscalYearStart, isIsoDate, monthsIn, presetRange, previousYear } from "./periods";

describe("report periods", () => {
  it("builds calendar presets", () => {
    expect(presetRange("this_month", "2026-02-14")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(presetRange("last_month", "2026-01-14")).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(presetRange("this_quarter", "2026-05-02")).toEqual({ from: "2026-04-01", to: "2026-06-30" });
    expect(presetRange("last_quarter", "2026-02-10")).toEqual({ from: "2025-10-01", to: "2025-12-31" });
  });

  it("follows the fiscal year start month", () => {
    expect(fiscalYearStart("2026-03-31", 7)).toBe("2025-07-01");
    expect(fiscalYearStart("2026-07-01", 7)).toBe("2026-07-01");
    expect(presetRange("this_year", "2026-03-31", 7)).toEqual({ from: "2025-07-01", to: "2026-06-30" });
    expect(presetRange("last_year", "2026-03-31", 1)).toEqual({ from: "2025-01-01", to: "2025-12-31" });
    expect(presetRange("year_to_date", "2026-03-31", 1)).toEqual({ from: "2026-01-01", to: "2026-03-31" });
  });

  it("compares with the same range a year earlier", () => {
    expect(previousYear({ from: "2024-02-01", to: "2024-02-29" })).toEqual({ from: "2023-02-01", to: "2023-02-28" });
    expect(addYears("2026-10-29", -1)).toBe("2025-10-29");
  });

  it("lists the months of a range", () => {
    expect(monthsIn({ from: "2025-11-15", to: "2026-02-01" })).toEqual(["2025-11-01", "2025-12-01", "2026-01-01", "2026-02-01"]);
  });

  it("validates ISO dates", () => {
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("2026-02-28")).toBe(true);
    expect(isIsoDate("28/02/2026")).toBe(false);
  });
});
