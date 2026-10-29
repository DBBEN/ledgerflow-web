// Report date ranges. Pure functions on ISO dates (UTC calendar days) so they can be tested and
// used on both server and client. Fiscal ranges follow organizations.fiscal_year_start_month.

export const RANGE_PRESETS = [
  { key: "this_month", label: "This month" },
  { key: "last_month", label: "Last month" },
  { key: "this_quarter", label: "This quarter" },
  { key: "last_quarter", label: "Last quarter" },
  { key: "this_year", label: "This fiscal year" },
  { key: "last_year", label: "Last fiscal year" },
  { key: "year_to_date", label: "Fiscal year to date" },
  { key: "custom", label: "Custom" },
] as const;

export type RangePreset = (typeof RANGE_PRESETS)[number]["key"];
export type DateRange = { from: string; to: string };

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string | null | undefined): value is string {
  if (!value || !ISO.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function iso(y: number, m: number, d: number) {
  return new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
}

function parts(date: string) {
  return { y: Number(date.slice(0, 4)), m: Number(date.slice(5, 7)) - 1 };
}

export function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// The same calendar day a number of years earlier (29 Feb → 28 Feb).
export function addYears(date: string, years: number) {
  const { y, m } = parts(date);
  const day = Number(date.slice(8, 10));
  const last = new Date(Date.UTC(y + years, m + 1, 0)).getUTCDate();
  return iso(y + years, m, Math.min(day, last));
}

// First day of the fiscal year containing `date`; startMonth is 1–12.
export function fiscalYearStart(date: string, startMonth: number) {
  const { y, m } = parts(date);
  return m + 1 >= startMonth ? iso(y, startMonth - 1, 1) : iso(y - 1, startMonth - 1, 1);
}

export function presetRange(preset: Exclude<RangePreset, "custom">, today: string, fiscalStartMonth = 1): DateRange {
  const { y, m } = parts(today);
  const q = Math.floor(m / 3) * 3;
  switch (preset) {
    case "this_month":
      return { from: iso(y, m, 1), to: iso(y, m + 1, 0) };
    case "last_month":
      return { from: iso(y, m - 1, 1), to: iso(y, m, 0) };
    case "this_quarter":
      return { from: iso(y, q, 1), to: iso(y, q + 3, 0) };
    case "last_quarter":
      return { from: iso(y, q - 3, 1), to: iso(y, q, 0) };
    case "this_year": {
      const from = fiscalYearStart(today, fiscalStartMonth);
      return { from, to: addDays(addYears(from, 1), -1) };
    }
    case "last_year": {
      const from = addYears(fiscalYearStart(today, fiscalStartMonth), -1);
      return { from, to: addDays(addYears(from, 1), -1) };
    }
    case "year_to_date":
      return { from: fiscalYearStart(today, fiscalStartMonth), to: today };
  }
}

// The same range a year earlier, for comparison columns.
export function previousYear(range: DateRange): DateRange {
  return { from: addYears(range.from, -1), to: addYears(range.to, -1) };
}

// First day of each month touched by the range.
export function monthsIn(range: DateRange) {
  const months: string[] = [];
  let { y, m } = parts(range.from);
  const end = parts(range.to);
  while (y < end.y || (y === end.y && m <= end.m)) {
    months.push(iso(y, m, 1));
    m++;
    if (m === 12) {
      m = 0;
      y++;
    }
  }
  return months;
}

export function monthLabel(month: string) {
  return new Date(`${month}T00:00:00Z`).toLocaleDateString("en-PH", { month: "short", year: "numeric", timeZone: "UTC" });
}

export function formatDate(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-PH", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function rangeLabel(range: DateRange) {
  return `${formatDate(range.from)} – ${formatDate(range.to)}`;
}
