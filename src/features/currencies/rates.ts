export type ExchangeRate = { currency_code: string; rate_date: string; rate: string };

// The rate a document dated `date` gets by default: the latest recorded on or before it, as the
// database's exchange_rate_on does. The base currency is always 1.
export function rateOn(rates: ExchangeRate[], currency: string, date: string, baseCurrency: string): string | null {
  if (currency === baseCurrency) return "1";
  let best: ExchangeRate | null = null;
  for (const r of rates) {
    if (r.currency_code !== currency || r.rate_date > date) continue;
    if (!best || r.rate_date > best.rate_date) best = r;
  }
  return best ? trimRate(best.rate) : null;
}

// "56.1234000000" → "56.1234" for display and inputs.
export function trimRate(rate: string) {
  return rate.includes(".") ? rate.replace(/0+$/, "").replace(/\.$/, "") : rate;
}
