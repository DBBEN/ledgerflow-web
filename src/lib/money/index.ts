import Decimal from "decimal.js";

// All money arithmetic goes through these helpers (ADR-0009). Amounts travel as decimal
// strings; JS numbers are never used for arithmetic on money.

export type MoneyInput = string | number | Decimal | null | undefined;

const MONEY_PATTERN = /^-?\d+(\.\d+)?$/;

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export function toDecimal(value: MoneyInput): Decimal {
  if (value === null || value === undefined || value === "") return new D(0);
  if (value instanceof Decimal) return new D(value);
  return new D(typeof value === "number" ? value.toString() : value.trim().replace(/,/g, ""));
}

// True for a plain decimal string ("1,234.50" allowed) with at most `scale` decimals.
export function isMoneyString(value: string, scale = 2): boolean {
  const cleaned = value.trim().replace(/,/g, "");
  if (!MONEY_PATTERN.test(cleaned)) return false;
  const decimals = cleaned.split(".")[1]?.length ?? 0;
  return decimals <= scale;
}

export function sum(values: MoneyInput[]): Decimal {
  return values.reduce<Decimal>((total, v) => total.plus(toDecimal(v)), new D(0));
}

export function round(value: MoneyInput, scale = 2): Decimal {
  return toDecimal(value).toDecimalPlaces(scale, Decimal.ROUND_HALF_UP);
}

// Canonical string for sending to the database ("1234.50").
export function toAmountString(value: MoneyInput, scale = 2): string {
  return round(value, scale).toFixed(scale);
}

// A document-currency amount in the base currency at an exchange rate (base per 1 unit), rounded
// to centavos as the database does (private.to_base).
export function toBase(value: MoneyInput, rate: MoneyInput): Decimal {
  return round(toDecimal(value).times(toDecimal(rate)), 2);
}

export function isZero(value: MoneyInput): boolean {
  return toDecimal(value).isZero();
}

export function equals(a: MoneyInput, b: MoneyInput): boolean {
  return toDecimal(a).equals(toDecimal(b));
}

// "₱1,234.50" / "-₱1,234.50". Formatting uses the decimal string, not a float.
export function formatMoney(value: MoneyInput, currency = "PHP", options: { symbol?: boolean; scale?: number } = {}) {
  const scale = options.scale ?? (currency === "JPY" ? 0 : 2);
  const rounded = round(value, scale);
  // Avoid "-0.00" for negative zero.
  const fixed = (rounded.isZero() ? rounded.abs() : rounded).toFixed(scale);
  const negative = fixed.startsWith("-");
  const [whole, fraction] = (negative ? fixed.slice(1) : fixed).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const body = fraction ? `${grouped}.${fraction}` : grouped;
  const symbol = options.symbol === false ? "" : currencySymbol(currency);
  return `${negative ? "-" : ""}${symbol}${body}`;
}

const SYMBOLS: Record<string, string> = { PHP: "₱", USD: "$", EUR: "€", JPY: "¥", SGD: "S$", GBP: "£" };

export function currencySymbol(currency: string) {
  return SYMBOLS[currency] ?? `${currency} `;
}

export { Decimal };

// Short axis labels: "₱50K", "₱1.2M", "-₱3.5K". Display only; never parse these back.
export function formatCompactMoney(value: MoneyInput, currency = "PHP") {
  const amount = toDecimal(value);
  const abs = amount.abs();
  const sign = amount.isNegative() && !amount.isZero() ? "-" : "";
  const units: [Decimal, string][] = [[new D("1e9"), "B"], [new D("1e6"), "M"], [new D("1e3"), "K"]];
  for (const [size, suffix] of units) {
    if (abs.gte(size)) {
      const scaled = abs.div(size).toDecimalPlaces(abs.div(size).gte(100) ? 0 : 1, Decimal.ROUND_HALF_UP);
      return `${sign}${currencySymbol(currency)}${scaled.toString()}${suffix}`;
    }
  }
  return `${sign}${currencySymbol(currency)}${abs.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toString()}`;
}
