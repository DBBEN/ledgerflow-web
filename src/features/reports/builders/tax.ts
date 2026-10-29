import "server-only";
import { formatMoney, sum, toDecimal, type Decimal } from "@/lib/money";
import { unwrap, type BuildContext } from "../context";
import { money, type ColumnKind, type ReportColumn, type ReportModel, type ReportRow } from "../model";
import { monthLabel, rangeLabel } from "../periods";
import type { ReportParams } from "../params";

// Titles, form codes and columns of tax reports are reference data (tax_report_definitions,
// ADR-0011); this file only maps the database rows onto them.

const MONEY_KEYS = new Set([
  "base", "tax", "gross_sales", "receipts", "tax_on_sales", "tax_on_receipts", "tax_accrued",
  "income_payment", "tax_withheld", "exempt", "zero_rated", "taxable", "no_vat", "gross",
]);

type Definition = { name: string; form_code: string | null; description: string; columns: ReportColumn[] };

async function definition(ctx: BuildContext, key: string, fallback: string): Promise<Definition> {
  const { data } = await ctx.supabase
    .from("tax_report_definitions")
    .select("name, form_code, description, columns")
    .eq("country_code", ctx.countryCode)
    .eq("key", key)
    .maybeSingle();
  const columns = Array.isArray(data?.columns) ? (data.columns as { key: string; label: string }[]) : [];
  return {
    name: data?.name ?? fallback,
    form_code: data?.form_code ?? null,
    description: data?.description ?? "",
    columns: columns.map((c) => ({ key: c.key, label: c.label, kind: (MONEY_KEYS.has(c.key) ? "money" : c.key === "rate" ? "percent" : "text") as ColumnKind })),
  };
}

function frame(ctx: BuildContext, p: ReportParams, def: Definition, columns: ReportColumn[], rows: ReportRow[], notes: string[] = []): ReportModel {
  return {
    title: def.form_code ? `${def.name} (${def.form_code})` : def.name,
    subtitle: rangeLabel(p.range),
    currency: ctx.currency,
    columns,
    rows,
    empty: "Nothing to report in this period.",
    notes: [def.description, ...notes, "Figures come from the books. Check them against BIR's current forms and instructions before filing."].filter(Boolean),
  };
}

const ratePercent = (rate: string | number | null) => (rate === null ? null : toDecimal(rate).times(100).toFixed(2));

function totalRow(columns: ReportColumn[], label: string, data: Record<string, string | null>[], firstKey: string): ReportRow {
  const cells: Record<string, string | null> = {};
  for (const c of columns) cells[c.key] = c.kind === "money" ? money(sum(data.map((d) => d[c.key]))) : null;
  cells[firstKey] = label;
  return { type: "total", cells };
}

const TREATMENT_NOTES: Record<string, string> = {
  non_vat_supplier: " — from non-VAT suppliers (no input VAT)",
  none: " — no VAT",
};

export async function vatSummary(ctx: BuildContext, p: ReportParams): Promise<ReportModel> {
  const def = await definition(ctx, "vat_summary", "VAT summary");
  const data = unwrap(
    await ctx.supabase
      .rpc("vat_summary", { p_organization_id: ctx.organizationId, p_from: p.range.from, p_to: p.range.to })
      .select("side, code, description, vat_treatment, base::text, tax::text"),
  );
  const columns = def.columns.filter((c) => c.key !== "side");
  const rows: ReportRow[] = [];
  const side = (key: "sales" | "purchase", label: string, totalLabel: string) => {
    const lines = data.filter((r) => r.side === key);
    if (!lines.length) return toDecimal(0);
    rows.push({ type: "section", cells: { code: label } });
    const cells = lines.map((r) => ({
      code: r.code,
      description: `${r.description}${TREATMENT_NOTES[r.vat_treatment ?? ""] ?? ""}`,
      base: money(r.base),
      tax: money(r.tax),
    }));
    for (const c of cells) rows.push({ depth: 1, cells: c });
    rows.push({ ...totalRow(columns, totalLabel, cells, "code"), type: "subtotal" });
    return sum(lines.map((r) => r.tax));
  };
  const output = side("sales", "Sales (output VAT)", "Total output VAT");
  const input = side("purchase", "Purchases (input VAT)", "Total input VAT");
  if (rows.length) rows.push({ type: "total", cells: { code: "Net VAT payable (output less input)", description: null, base: null, tax: money(output.minus(input)) } });
  return frame(ctx, p, def, columns, rows, ["A negative net amount is excess input VAT to carry over."]);
}

export async function percentageTax(ctx: BuildContext, p: ReportParams): Promise<ReportModel> {
  const def = await definition(ctx, "percentage_tax", "Percentage tax");
  const data = unwrap(
    await ctx.supabase
      .rpc("percentage_tax_summary", { p_organization_id: ctx.organizationId, p_from: p.range.from, p_to: p.range.to })
      .select("month, rate::text, gross_sales::text, receipts::text, tax_on_sales::text, tax_on_receipts::text, tax_accrued::text"),
  );
  const cells = data.map((r) => ({
    month: monthLabel(r.month),
    rate: ratePercent(r.rate),
    gross_sales: money(r.gross_sales),
    receipts: money(r.receipts),
    tax_on_sales: money(r.tax_on_sales),
    tax_on_receipts: money(r.tax_on_receipts),
    tax_accrued: money(r.tax_accrued),
  }));
  const any = data.some((r) => !toDecimal(r.gross_sales).isZero() || !toDecimal(r.receipts).isZero() || !toDecimal(r.tax_accrued).isZero());
  const rows: ReportRow[] = any ? [...cells.map((c) => ({ cells: c })), totalRow(def.columns, "Total", cells, "month")] : [];
  return frame(ctx, p, def, def.columns, rows, [
    "Tax on sales applies when percentage tax is based on gross sales; tax on receipts when it is based on collections (⚠️ to confirm with your accountant, see Q5 and Q19).",
  ]);
}

export async function withholding(ctx: BuildContext, p: ReportParams, direction: "issued" | "received"): Promise<ReportModel> {
  const def = await definition(ctx, direction === "issued" ? "withholding_issued" : "withholding_received", "Withholding tax");
  const data = unwrap(
    await ctx.supabase
      .rpc("withholding_summary", { p_organization_id: ctx.organizationId, p_from: p.range.from, p_to: p.range.to, p_direction: direction })
      .select("contact_id, contact_name, tin, atc, description, rate::text, income_payment::text, tax_withheld::text"),
  );
  const cells = data.map((r) => ({
    tin: r.tin,
    contact_name: r.contact_name,
    atc: r.atc,
    description: r.description,
    rate: ratePercent(r.rate),
    income_payment: money(r.income_payment),
    tax_withheld: money(r.tax_withheld),
  }));
  const link = (id: string | null) =>
    id ? { contact_name: `/o/${ctx.orgSlug}/${direction === "issued" ? "purchases/vendors" : "sales/customers"}/${id}` } : undefined;
  const rows: ReportRow[] = cells.map((c, i) => ({ cells: c, links: link(data[i].contact_id) }));
  if (rows.length) rows.push(totalRow(def.columns, "Total", cells, "tin"));

  // Per-ATC totals, as the return asks for them.
  const byAtc = new Map<string, { description: string; income: Decimal; withheld: Decimal }>();
  for (const r of data) {
    const a = byAtc.get(r.atc ?? "") ?? { description: r.description ?? "", income: toDecimal(0), withheld: toDecimal(0) };
    a.income = a.income.plus(toDecimal(r.income_payment));
    a.withheld = a.withheld.plus(toDecimal(r.tax_withheld));
    byAtc.set(r.atc ?? "", a);
  }
  const atcNotes = [...byAtc.entries()].map(
    ([atc, a]) => `${atc}: income ${formatMoney(a.income, ctx.currency)}, withheld ${formatMoney(a.withheld, ctx.currency)}`,
  );
  return frame(ctx, p, def, def.columns, rows, atcNotes.length ? [`By ATC — ${atcNotes.join("; ")}.`] : []);
}

export async function summaryList(ctx: BuildContext, p: ReportParams, side: "sales" | "purchase"): Promise<ReportModel> {
  const def = await definition(ctx, side === "sales" ? "sls" : "slp", side === "sales" ? "Summary list of sales" : "Summary list of purchases");
  const data = unwrap(
    await ctx.supabase
      .rpc("vat_by_contact", { p_organization_id: ctx.organizationId, p_from: p.range.from, p_to: p.range.to, p_side: side })
      .select("contact_id, contact_name, tin, exempt::text, zero_rated::text, taxable::text, no_vat::text, tax::text, gross::text"),
  );
  const cells = data.map((r) => ({
    tin: r.tin,
    contact_name: r.contact_name ?? "No contact",
    exempt: money(r.exempt),
    zero_rated: money(r.zero_rated),
    taxable: money(r.taxable),
    no_vat: money(r.no_vat),
    tax: money(r.tax),
    gross: money(r.gross),
  }));
  const rows: ReportRow[] = cells.map((c, i) => ({
    cells: c,
    links: data[i].contact_id ? { contact_name: `/o/${ctx.orgSlug}/${side === "sales" ? "sales/customers" : "purchases/vendors"}/${data[i].contact_id}` } : undefined,
  }));
  if (rows.length) rows.push(totalRow(def.columns, "Total", cells, "tin"));
  return frame(ctx, p, def, def.columns, rows, [
    "This is the data for the summary list, not BIR's DAT file format (⚠️ Q25).",
  ]);
}
