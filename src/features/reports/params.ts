import { isIsoDate, presetRange, RANGE_PRESETS, type DateRange, type RangePreset } from "./periods";

export type Basis = "accrual" | "cash";

export type ReportParams = {
  preset: RangePreset;
  range: DateRange;
  asOf: string;
  basis: Basis;
  group: string;
  accountId: string | null;
  budgetId: string | null;
  compare: boolean;
};

export type ParamDefaults = { preset?: Exclude<RangePreset, "custom">; group?: string; groups?: readonly string[] };

type Search = Record<string, string | string[] | undefined> | URLSearchParams;

function read(sp: Search, key: string) {
  const value = sp instanceof URLSearchParams ? sp.get(key) : sp[key];
  return (Array.isArray(value) ? value[0] : value) ?? undefined;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// "Today" in the organization's time zone, as an ISO date.
export function orgToday(timeZone: string, now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

// Parses ?preset=&from=&to=&as_of=&basis=&group=&account=&budget=&compare=1. A custom range needs both
// dates; anything invalid falls back to the report's defaults.
export function parseReportParams(sp: Search, today: string, fiscalStartMonth: number, defaults: ParamDefaults = {}): ReportParams {
  const fallback = defaults.preset ?? "this_month";
  const presetParam = read(sp, "preset");
  const from = read(sp, "from");
  const to = read(sp, "to");
  let preset: RangePreset = RANGE_PRESETS.some((p) => p.key === presetParam) ? (presetParam as RangePreset) : fallback;
  let range: DateRange;
  if (preset === "custom" || (!presetParam && (from || to))) {
    if (isIsoDate(from) && isIsoDate(to) && from <= to) {
      preset = "custom";
      range = { from, to };
    } else {
      preset = fallback;
      range = presetRange(fallback, today, fiscalStartMonth);
    }
  } else {
    range = presetRange(preset, today, fiscalStartMonth);
  }

  const asOfParam = read(sp, "as_of");
  const groupParam = read(sp, "group");
  const account = read(sp, "account");
  const budget = read(sp, "budget");
  return {
    preset,
    range,
    asOf: isIsoDate(asOfParam) ? asOfParam : today,
    basis: read(sp, "basis") === "cash" ? "cash" : "accrual",
    group: groupParam && defaults.groups?.includes(groupParam) ? groupParam : (defaults.group ?? ""),
    accountId: account && UUID.test(account) ? account : null,
    budgetId: budget && UUID.test(budget) ? budget : null,
    compare: read(sp, "compare") === "1",
  };
}

// Query string for links that keep the current filters.
export function paramsQuery(p: ReportParams, overrides: Record<string, string | null> = {}) {
  const q = new URLSearchParams();
  if (p.preset === "custom") {
    q.set("preset", "custom");
    q.set("from", p.range.from);
    q.set("to", p.range.to);
  } else {
    q.set("preset", p.preset);
  }
  q.set("as_of", p.asOf);
  if (p.basis === "cash") q.set("basis", "cash");
  if (p.group) q.set("group", p.group);
  if (p.accountId) q.set("account", p.accountId);
  if (p.budgetId) q.set("budget", p.budgetId);
  if (p.compare) q.set("compare", "1");
  for (const [k, v] of Object.entries(overrides)) {
    if (v === null) q.delete(k);
    else q.set(k, v);
  }
  return q.toString();
}
