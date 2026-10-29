import "server-only";
import { sum, toDecimal, type Decimal } from "@/lib/money";
import type { Database } from "@/lib/db.types";
import { ACCOUNT_TYPE_LABELS } from "@/features/accountant/accounts/schemas";
import { unwrap, type BuildContext } from "../context";
import { money, moneyColumns, type ReportModel, type ReportRow } from "../model";
import { addYears, fiscalYearStart, formatDate, monthLabel, monthsIn, previousYear, rangeLabel, type DateRange } from "../periods";
import { paramsQuery, type ReportParams } from "../params";

type Subtype = Database["public"]["Enums"]["account_subtype"];
type Col = { key: string; label: string };
type AccountValues = { id: string; code: string; name: string; subtype: Subtype; values: Record<string, Decimal> };

const zero = () => toDecimal(0);

function collect(rows: { account_id: string | null; code: string | null; name: string | null; account_subtype: Subtype; col: string; amount: string }[]) {
  const accounts = new Map<string, AccountValues>();
  for (const r of rows) {
    if (!r.account_id) continue;
    const a = accounts.get(r.account_id) ?? { id: r.account_id, code: r.code ?? "", name: r.name ?? "", subtype: r.account_subtype, values: {} };
    a.values[r.col] = (a.values[r.col] ?? zero()).plus(toDecimal(r.amount));
    accounts.set(r.account_id, a);
  }
  return [...accounts.values()].sort((x, y) => x.code.localeCompare(y.code));
}

function cells(label: string, columns: Col[], values: Record<string, Decimal>) {
  const out: Record<string, string | null> = { account: label };
  for (const c of columns) out[c.key] = money(values[c.key] ?? zero());
  return out;
}

function totals(columns: Col[], accounts: { values: Record<string, Decimal> }[], sign = 1) {
  const out: Record<string, Decimal> = {};
  for (const c of columns) out[c.key] = sum(accounts.map((a) => a.values[c.key] ?? zero())).times(sign);
  return out;
}

function combine(columns: Col[], parts: { values: Record<string, Decimal>; sign: number }[]) {
  const out: Record<string, Decimal> = {};
  for (const c of columns) out[c.key] = sum(parts.map((p) => (p.values[c.key] ?? zero()).times(p.sign)));
  return out;
}

// Header row, one row per account (linked to its transactions), and a total row. Returns the
// section total, or null when the section has no accounts and is left out.
function section(
  rows: ReportRow[],
  label: string,
  accounts: AccountValues[],
  columns: Col[],
  depth: number,
  link: (a: AccountValues) => string | undefined,
  sign = 1,
) {
  if (accounts.length === 0) return null;
  rows.push({ type: "section", depth, cells: { account: label } });
  for (const a of accounts) {
    const href = link(a);
    const values: Record<string, Decimal> = {};
    for (const c of columns) values[c.key] = (a.values[c.key] ?? zero()).times(sign);
    rows.push({ depth: depth + 1, cells: cells(`${a.code} ${a.name}`, columns, values), links: href ? { account: href } : undefined });
  }
  const total = totals(columns, accounts, sign);
  rows.push({ type: "subtotal", depth, cells: cells(`Total ${label.toLowerCase()}`, columns, total) });
  return total;
}

function transactionsLink(ctx: BuildContext, p: ReportParams, range: DateRange) {
  return (a: { id: string }) =>
    `/o/${ctx.orgSlug}/reports/account-transactions?${paramsQuery(p, { preset: "custom", from: range.from, to: range.to, account: a.id, group: null, compare: null })}`;
}

const isSubtype = (...subtypes: Subtype[]) => (a: AccountValues) => subtypes.includes(a.subtype);

// ---------------------------------------------------------------------------------------------
// Profit and loss: by total (optionally against the same period a year earlier) or by month.
// ---------------------------------------------------------------------------------------------

export async function profitAndLoss(ctx: BuildContext, p: ReportParams): Promise<ReportModel> {
  const byMonth = p.group === "month";
  const ranges: { key: string; label: string; range: DateRange }[] = [{ key: "current", label: byMonth ? "" : "Amount", range: p.range }];
  if (p.compare && !byMonth) {
    ranges[0].label = rangeLabel(p.range);
    ranges.push({ key: "previous", label: rangeLabel(previousYear(p.range)), range: previousYear(p.range) });
  }

  const fetched = await Promise.all(
    ranges.map(async (r) =>
      unwrap(
        await ctx.supabase
          .rpc("profit_and_loss", { p_organization_id: ctx.organizationId, p_from: r.range.from, p_to: r.range.to, p_basis: p.basis })
          .select("month, account_id, code, name, account_subtype, amount::text"),
      ).map((row) => ({ ...row, col: byMonth ? row.month : r.key })),
    ),
  );

  const columns: Col[] = byMonth ? monthsIn(p.range).map((m) => ({ key: m, label: monthLabel(m) })) : ranges.map((r) => ({ key: r.key, label: r.label }));
  const accounts = collect(fetched.flat());
  if (byMonth) for (const a of accounts) a.values.total = sum(Object.values(a.values));
  const allColumns = byMonth ? [...columns, { key: "total", label: "Total" }] : columns;

  const rows: ReportRow[] = [];
  const link = transactionsLink(ctx, p, p.range);
  const income = section(rows, "Income", accounts.filter(isSubtype("income")), allColumns, 0, link);
  const cogs = section(rows, "Cost of goods sold", accounts.filter(isSubtype("cost_of_goods_sold")), allColumns, 0, link);
  const none = {} as Record<string, Decimal>;
  if (cogs) rows.push({ type: "total", cells: cells("Gross profit", allColumns, combine(allColumns, [{ values: income ?? none, sign: 1 }, { values: cogs, sign: -1 }])) });
  const expenses = section(rows, "Operating expenses", accounts.filter(isSubtype("expense")), allColumns, 0, link);
  const otherIncome = section(rows, "Other income", accounts.filter(isSubtype("other_income")), allColumns, 0, link);
  const otherExpenses = section(rows, "Other expenses", accounts.filter(isSubtype("other_expense")), allColumns, 0, link);
  const operating = combine(allColumns, [
    { values: income ?? none, sign: 1 },
    { values: cogs ?? none, sign: -1 },
    { values: expenses ?? none, sign: -1 },
  ]);
  if (otherIncome || otherExpenses) rows.push({ type: "total", cells: cells("Operating profit", allColumns, operating) });
  const net = combine(allColumns, [
    { values: operating, sign: 1 },
    { values: otherIncome ?? none, sign: 1 },
    { values: otherExpenses ?? none, sign: -1 },
  ]);
  rows.push({ type: "total", cells: cells("Net profit", allColumns, net) });

  return {
    title: "Profit and loss",
    subtitle: `${rangeLabel(p.range)} · ${p.basis === "cash" ? "Cash basis" : "Accrual basis"}`,
    currency: ctx.currency,
    columns: [{ key: "account", label: "Account", kind: "text" }, ...moneyColumns(allColumns)],
    rows: accounts.length ? rows : [],
    empty: "No income or expenses in this period.",
    notes:
      p.basis === "cash"
        ? ["Cash basis: invoices, bills and credits count when payments, applied credits or refunds settle them, in proportion to the amount settled."]
        : undefined,
  };
}

// ---------------------------------------------------------------------------------------------
// Balance sheet and trial balance (account_balances_at; ARCHITECTURE §6.3 for earnings).
// ---------------------------------------------------------------------------------------------

async function balancesAt(ctx: BuildContext, asOf: string, col: string) {
  return unwrap(
    await ctx.supabase
      .rpc("account_balances_at", { p_organization_id: ctx.organizationId, p_as_of: asOf })
      .select("line_kind, account_id, code, name, account_type, account_subtype, balance::text"),
  ).map((r) => ({ ...r, col, amount: r.balance }));
}

export async function balanceSheet(ctx: BuildContext, p: ReportParams): Promise<ReportModel> {
  const dates = [{ key: "current", label: p.compare ? formatDate(p.asOf) : "Amount", asOf: p.asOf }];
  if (p.compare) dates.push({ key: "previous", label: formatDate(addYears(p.asOf, -1)), asOf: addYears(p.asOf, -1) });
  const fetched = (await Promise.all(dates.map((d) => balancesAt(ctx, d.asOf, d.key)))).flat();
  const columns: Col[] = dates.map((d) => ({ key: d.key, label: d.label }));

  const bsRows = fetched.filter((r) => r.line_kind === "account" && ["asset", "liability", "equity"].includes(r.account_type));
  const accounts = collect(bsRows);
  const pnl = collect(fetched.filter((r) => r.line_kind === "account" && ["income", "expense"].includes(r.account_type)));
  const prior: Record<string, Decimal> = {};
  for (const r of fetched.filter((r) => r.line_kind === "prior_years_earnings")) prior[r.col] = toDecimal(r.amount).negated();
  const currentYear = totals(columns, pnl, -1);

  const rows: ReportRow[] = [];
  const link = (a: AccountValues) =>
    `/o/${ctx.orgSlug}/reports/account-transactions?${paramsQuery(p, { preset: "custom", from: fiscalYearStart(p.asOf, ctx.fiscalStartMonth), to: p.asOf, account: a.id, compare: null })}`;

  rows.push({ type: "section", cells: { account: "Assets" } });
  const current = section(rows, "Current assets", accounts.filter(isSubtype("cash", "bank", "e_wallet", "accounts_receivable", "other_current_asset", "input_tax", "withholding_receivable", "inventory")), columns, 1, link);
  const fixed = section(rows, "Property and equipment", accounts.filter(isSubtype("fixed_asset", "accumulated_depreciation")), columns, 1, link);
  const other = section(rows, "Other assets", accounts.filter(isSubtype("other_asset")), columns, 1, link);
  const none = {} as Record<string, Decimal>;
  const assets = combine(columns, [current, fixed, other].map((v) => ({ values: v ?? none, sign: 1 })));
  rows.push({ type: "total", cells: cells("Total assets", columns, assets) });

  rows.push({ type: "section", cells: { account: "Liabilities and equity" } });
  const currentLiab = section(rows, "Current liabilities", accounts.filter(isSubtype("accounts_payable", "credit_card", "other_current_liability", "output_tax", "tax_payable")), columns, 1, link, -1);
  const longTerm = section(rows, "Long-term liabilities", accounts.filter(isSubtype("long_term_liability")), columns, 1, link, -1);
  const liabilities = combine(columns, [currentLiab, longTerm].map((v) => ({ values: v ?? none, sign: 1 })));
  rows.push({ type: "subtotal", depth: 1, cells: cells("Total liabilities", columns, liabilities) });

  const equityAccounts = accounts.filter(isSubtype("equity", "retained_earnings", "opening_balance_equity"));
  rows.push({ type: "section", depth: 1, cells: { account: "Equity" } });
  for (const a of equityAccounts) {
    const values: Record<string, Decimal> = {};
    for (const c of columns) values[c.key] = (a.values[c.key] ?? zero()).negated();
    rows.push({ depth: 2, cells: cells(`${a.code} ${a.name}`, columns, values), links: { account: link(a) } });
  }
  rows.push({ depth: 2, cells: cells("Retained earnings (prior years)", columns, prior) });
  rows.push({ depth: 2, cells: cells("Current year earnings", columns, currentYear) });
  const equity = combine(columns, [
    { values: totals(columns, equityAccounts, -1), sign: 1 },
    { values: prior, sign: 1 },
    { values: currentYear, sign: 1 },
  ]);
  rows.push({ type: "subtotal", depth: 1, cells: cells("Total equity", columns, equity) });
  const liabilitiesAndEquity = combine(columns, [
    { values: liabilities, sign: 1 },
    { values: equity, sign: 1 },
  ]);
  rows.push({ type: "total", cells: cells("Total liabilities and equity", columns, liabilitiesAndEquity) });

  const unbalanced = columns.filter((c) => !(assets[c.key] ?? zero()).equals(liabilitiesAndEquity[c.key] ?? zero()));
  return {
    title: "Balance sheet",
    subtitle: `As of ${formatDate(p.asOf)}`,
    currency: ctx.currency,
    columns: [{ key: "account", label: "Account", kind: "text" }, ...moneyColumns(columns)],
    rows,
    notes: [
      "Current year earnings run from the start of the fiscal year containing the date; earlier years are in retained earnings. No closing entries are posted.",
      ...(unbalanced.length ? ["Assets do not equal liabilities and equity. Please report this: the ledger should always balance."] : []),
    ],
  };
}

export async function trialBalance(ctx: BuildContext, p: ReportParams): Promise<ReportModel> {
  const rows = await balancesAt(ctx, p.asOf, "current");
  const out: ReportRow[] = rows.map((r) => {
    const balance = toDecimal(r.amount);
    const label = r.line_kind === "prior_years_earnings" ? "Retained earnings (prior years)" : `${r.code} ${r.name}`;
    return {
      cells: {
        account: label,
        type: ACCOUNT_TYPE_LABELS[r.account_type],
        debit: balance.isPositive() && !balance.isZero() ? money(balance) : null,
        credit: balance.isNegative() ? money(balance.negated()) : null,
      },
      links:
        r.account_id && r.line_kind === "account"
          ? { account: `/o/${ctx.orgSlug}/reports/account-transactions?${paramsQuery(p, { preset: "custom", from: fiscalYearStart(p.asOf, ctx.fiscalStartMonth), to: p.asOf, account: r.account_id })}` }
          : undefined,
    };
  });
  const debit = sum(rows.map((r) => (toDecimal(r.amount).isPositive() ? r.amount : "0")));
  const credit = sum(rows.map((r) => (toDecimal(r.amount).isNegative() ? toDecimal(r.amount).negated() : "0")));
  if (out.length) out.push({ type: "total", cells: { account: "Total", type: null, debit: money(debit), credit: money(credit) } });
  return {
    title: "Trial balance",
    subtitle: `As of ${formatDate(p.asOf)}`,
    currency: ctx.currency,
    columns: [
      { key: "account", label: "Account", kind: "text" },
      { key: "type", label: "Type", kind: "text" },
      { key: "debit", label: "Debit", kind: "money" },
      { key: "credit", label: "Credit", kind: "money" },
    ],
    rows: out,
    empty: "No posted transactions yet.",
    notes: [
      "Income and expense accounts show the current fiscal year; earlier years are one retained earnings line.",
      ...(debit.equals(credit) ? [] : ["Debits and credits differ. Please report this: the ledger should always balance."]),
    ],
  };
}

// ---------------------------------------------------------------------------------------------
// Cash flow statement, indirect method.
// ---------------------------------------------------------------------------------------------

export async function cashFlow(ctx: BuildContext, p: ReportParams): Promise<ReportModel> {
  const data = unwrap(
    await ctx.supabase
      .rpc("cash_flow", { p_organization_id: ctx.organizationId, p_from: p.range.from, p_to: p.range.to })
      .select("section, line_kind, account_id, code, name, amount::text"),
  );
  const columns: Col[] = [{ key: "amount", label: "Amount" }];
  const value = (kind: string) => toDecimal(data.find((r) => r.line_kind === kind)?.amount ?? "0");
  const rows: ReportRow[] = [];
  const link = transactionsLink(ctx, p, p.range);
  const sectionTotal = (key: string, label: string, lead: { label: string; amount: Decimal } | null) => {
    const lines = data.filter((r) => r.section === key && r.line_kind === "account");
    rows.push({ type: "section", cells: { account: label } });
    if (lead) rows.push({ depth: 1, cells: cells(lead.label, columns, { amount: lead.amount }) });
    if (lead && lines.length) rows.push({ depth: 1, cells: { account: "Changes in:", amount: null } });
    for (const r of lines) {
      rows.push({ depth: lead ? 2 : 1, cells: cells(`${r.code} ${r.name}`, columns, { amount: toDecimal(r.amount) }), links: r.account_id ? { account: link({ id: r.account_id }) } : undefined });
    }
    const total = sum(lines.map((r) => r.amount)).plus(lead?.amount ?? zero());
    rows.push({ type: "subtotal", cells: cells(`Net cash from ${label.toLowerCase()}`, columns, { amount: total }) });
    return total;
  };

  const operating = sectionTotal("operating", "Operating activities", { label: "Net income", amount: value("net_income") });
  const investing = sectionTotal("investing", "Investing activities", null);
  const financing = sectionTotal("financing", "Financing activities", null);
  const change = operating.plus(investing).plus(financing);
  const begin = value("cash_begin");
  const end = value("cash_end");
  rows.push({ type: "total", cells: cells("Net change in cash", columns, { amount: change }) });
  rows.push({ cells: cells("Cash at beginning of period", columns, { amount: begin }) });
  rows.push({ type: "total", cells: cells("Cash at end of period", columns, { amount: end }) });

  return {
    title: "Cash flow statement",
    subtitle: `${rangeLabel(p.range)} · Indirect method`,
    currency: ctx.currency,
    columns: [{ key: "account", label: "", kind: "text" }, ...moneyColumns(columns)],
    rows,
    notes: [
      "Cash is cash on hand, bank and e-wallet accounts and undeposited funds. Opening balances are part of beginning cash, not inflows. A positive change in an account means cash came in.",
      ...(begin.plus(change).equals(end) ? [] : ["Beginning cash plus the change does not equal ending cash. Please report this."]),
    ],
  };
}
