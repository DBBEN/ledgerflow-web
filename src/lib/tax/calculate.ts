import Decimal from "decimal.js";

// TypeScript mirror of private.calculate_lines() (supabase/migrations/*_tax_engine.sql), used
// for instant previews in forms. The database result is authoritative (ADR-0005). Both are
// tested against tests/fixtures/tax/*.json, so input and output shapes match exactly.

// "non_vat_supplier": a VAT organization buying from a non-VAT supplier (no input VAT).
export type VatTreatment = "vatable" | "zero_rated" | "exempt" | "non_vat_supplier" | "none";

export type TaxLineInput = {
  quantity: string;
  unit_price: string;
  discount_rate: string;
  vat_treatment: VatTreatment;
  tax_rate: string;
  withholding_rate: string | null;
};

export type TaxInput = {
  prices_include_tax: boolean;
  minor_units: number;
  percentage_tax_rate: string | null;
  // Non-VAT organization buying from a VAT supplier: the cost includes VAT, but withholding is
  // computed on the amount net of VAT (⚠️ Q7).
  supplier_vat_rate?: string | null;
  lines: TaxLineInput[];
};

export type TaxLineResult = {
  line_amount: string;
  net_amount: string;
  tax_amount: string;
  gross_amount: string;
  withholding_base: string;
  withholding_amount: string;
};

export type TaxTotals = {
  subtotal: string;
  discount_total: string;
  vatable_amount: string;
  vat_exempt_amount: string;
  zero_rated_amount: string;
  tax_total: string;
  total: string;
  withholding_total: string;
  percentage_tax_total: string;
};

export type TaxResult = { lines: TaxLineResult[]; totals: TaxTotals };

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

function dec(value: string | null | undefined, fallback: string) {
  const v = (value ?? "").toString().trim().replace(/,/g, "");
  try {
    return new D(v === "" ? fallback : v);
  } catch {
    return new D(fallback);
  }
}

export function calculateLines(input: TaxInput): TaxResult {
  const scale = input.minor_units ?? 2;
  const round = (d: Decimal) => d.toDecimalPlaces(scale, Decimal.ROUND_HALF_UP);
  const fmt = (d: Decimal) => round(d).toFixed(scale);
  const pctRate = input.percentage_tax_rate ? new D(input.percentage_tax_rate) : null;
  const supplierRate = dec(input.supplier_vat_rate, "0");

  const t = {
    subtotal: new D(0), discount: new D(0), vatable: new D(0), exempt: new D(0), zero: new D(0),
    tax: new D(0), total: new D(0), wht: new D(0),
  };

  const lines = input.lines.map((line) => {
    const qty = dec(line.quantity, "1");
    const price = dec(line.unit_price, "0");
    const disc = dec(line.discount_rate, "0");
    const rate = line.vat_treatment === "vatable" ? dec(line.tax_rate, "0") : new D(0);
    const wrate = dec(line.withholding_rate, "0");

    const full = round(qty.times(price));
    const amount = round(qty.times(price).times(new D(1).minus(disc)));
    let net: Decimal;
    let tax: Decimal;
    if (input.prices_include_tax && rate.gt(0)) {
      net = round(amount.div(new D(1).plus(rate)));
      tax = amount.minus(net);
    } else {
      net = amount;
      tax = round(net.times(rate));
    }
    const base = wrate.isZero()
      ? new D(0)
      : line.vat_treatment === "none" && supplierRate.gt(0)
        ? round(net.div(new D(1).plus(supplierRate)))
        : net;
    const wht = round(base.times(wrate));

    t.subtotal = t.subtotal.plus(net);
    t.discount = t.discount.plus(full.minus(amount));
    t.tax = t.tax.plus(tax);
    t.total = t.total.plus(net).plus(tax);
    t.wht = t.wht.plus(wht);
    if (line.vat_treatment === "vatable") t.vatable = t.vatable.plus(net);
    else if (line.vat_treatment === "exempt") t.exempt = t.exempt.plus(net);
    else if (line.vat_treatment === "zero_rated") t.zero = t.zero.plus(net);

    return {
      line_amount: fmt(amount),
      net_amount: fmt(net),
      tax_amount: fmt(tax),
      gross_amount: fmt(net.plus(tax)),
      withholding_base: fmt(base),
      withholding_amount: fmt(wht),
    };
  });

  return {
    lines,
    totals: {
      subtotal: fmt(t.subtotal),
      discount_total: fmt(t.discount),
      vatable_amount: fmt(t.vatable),
      vat_exempt_amount: fmt(t.exempt),
      zero_rated_amount: fmt(t.zero),
      tax_total: fmt(t.tax),
      total: fmt(t.total),
      withholding_total: fmt(t.wht),
      percentage_tax_total: fmt(pctRate ? t.subtotal.times(pctRate) : new D(0)),
    },
  };
}
