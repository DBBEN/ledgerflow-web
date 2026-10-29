import { isMoneyString, sum, toDecimal } from "@/lib/money";

// A budget in the editor: one row of 12 monthly amounts (as typed) per account.
export type BudgetGrid = Record<string, string[]>;

// The first day of each month of the fiscal year starting on `fiscalYearStart` (YYYY-MM-01).
export function fiscalMonths(fiscalYearStart: string): string[] {
  const y = Number(fiscalYearStart.slice(0, 4));
  const m = Number(fiscalYearStart.slice(5, 7)) - 1;
  return Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(y, m + i, 1)).toISOString().slice(0, 10));
}

// The first day of the fiscal year that contains `date`.
export function fiscalYearStartOf(date: string, fiscalStartMonth: number) {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  const startYear = m >= fiscalStartMonth ? y : y - 1;
  return `${startYear}-${String(fiscalStartMonth).padStart(2, "0")}-01`;
}

// "FY 2026" for a calendar year, "FY Jul 2026 – Jun 2027" otherwise.
export function fiscalYearLabel(fiscalYearStart: string) {
  const months = fiscalMonths(fiscalYearStart);
  if (fiscalYearStart.slice(5, 7) === "01") return `FY ${fiscalYearStart.slice(0, 4)}`;
  const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-PH", { month: "short", year: "numeric", timeZone: "UTC" });
  return `FY ${fmt(months[0])} – ${fmt(months[11])}`;
}

export function monthLabel(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-PH", { month: "short", timeZone: "UTC" });
}

export function isAmount(value: string) {
  return value.trim() === "" || isMoneyString(value, 2);
}

export function rowTotal(row: string[]) {
  return sum(row.map((v) => (isAmount(v) ? v || "0" : "0")));
}

// Lines for save_budget: non-zero months only.
export function toRpcLines(grid: BudgetGrid, months: string[]) {
  return Object.entries(grid).flatMap(([accountId, row]) =>
    row
      .map((value, i) => ({ account_id: accountId, period_start: months[i], amount: (value || "0").replace(/,/g, "") }))
      .filter((l) => isMoneyString(l.amount, 2) && !toDecimal(l.amount).isZero()),
  );
}

// Saved lines (or last year's actuals moved forward a year) as a grid for the given months.
export function toGrid(lines: { account_id: string; period_start: string; amount: string }[], months: string[], shiftYears = 0): BudgetGrid {
  const grid: BudgetGrid = {};
  for (const l of lines) {
    const date = shiftYears ? `${Number(l.period_start.slice(0, 4)) + shiftYears}${l.period_start.slice(4)}` : l.period_start;
    const i = months.indexOf(date);
    if (i < 0) continue;
    grid[l.account_id] ??= Array(12).fill("");
    grid[l.account_id][i] = toDecimal(l.amount).toFixed(2);
  }
  return grid;
}
