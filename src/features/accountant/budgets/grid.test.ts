import { describe, expect, it } from "vitest";
import { fiscalMonths, fiscalYearLabel, fiscalYearStartOf, rowTotal, toGrid, toRpcLines } from "./grid";

describe("budget grid", () => {
  it("lists the months of a fiscal year", () => {
    expect(fiscalMonths("2026-07-01")).toEqual([
      "2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01", "2026-12-01",
      "2027-01-01", "2027-02-01", "2027-03-01", "2027-04-01", "2027-05-01", "2027-06-01",
    ]);
  });

  it("finds the fiscal year of a date and names it", () => {
    expect(fiscalYearStartOf("2026-10-29", 1)).toBe("2026-01-01");
    expect(fiscalYearStartOf("2026-03-15", 7)).toBe("2025-07-01");
    expect(fiscalYearLabel("2026-01-01")).toBe("FY 2026");
    expect(fiscalYearLabel("2025-07-01")).toMatch(/^FY Jul 2025 – Jun 2026$/);
  });

  it("turns the grid into non-zero lines and back", () => {
    const months = fiscalMonths("2026-01-01");
    const grid = { a1: ["1,000", "", "0", ...Array(9).fill("250.5")], a2: Array(12).fill("") };
    const lines = toRpcLines(grid, months);
    expect(lines).toHaveLength(10);
    expect(lines[0]).toEqual({ account_id: "a1", period_start: "2026-01-01", amount: "1000" });
    expect(rowTotal(grid.a1).toFixed(2)).toBe("3254.50");
    expect(toGrid([{ account_id: "a1", period_start: "2025-03-01", amount: "12.5000" }], months, 1).a1[2]).toBe("12.50");
  });
});
