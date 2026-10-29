import "server-only";
import { sum, toDecimal } from "@/lib/money";
import { DOCUMENT_TYPE_LABELS, documentHref } from "@/features/documents/paths";
import { fetchAll, unwrap, type BuildContext } from "../context";
import { money, percent, type ReportModel, type ReportRow } from "../model";
import { formatDate, monthLabel, rangeLabel } from "../periods";
import { paramsQuery, type ReportParams } from "../params";

const basisLabel = (p: ReportParams) => (p.basis === "cash" ? "Cash basis" : "Accrual basis");

// ---------------------------------------------------------------------------------------------
// Sales and expenses
// ---------------------------------------------------------------------------------------------

export const SALES_GROUPS = [
  { key: "customer", label: "Customer" },
  { key: "item", label: "Item" },
  { key: "month", label: "Month" },
] as const;

export async function salesReport(ctx: BuildContext, p: ReportParams): Promise<ReportModel> {
  const byItem = p.group === "item";
  const basis = byItem ? "accrual" : p.basis;
  const data = unwrap(
    await ctx.supabase
      .rpc("sales_by", { p_organization_id: ctx.organizationId, p_from: p.range.from, p_to: p.range.to, p_group: p.group, p_basis: basis })
      .select("group_key, label, document_count, quantity::text, amount::text"),
  );
  const total = sum(data.map((r) => r.amount));
  const groupLabel = SALES_GROUPS.find((g) => g.key === p.group)?.label ?? "Customer";
  const rows: ReportRow[] = data.map((r) => ({
    cells: {
      name: p.group === "month" ? monthLabel(r.label ?? r.group_key ?? "") : (r.label ?? (byItem ? "No item (description only)" : "No customer")),
      count: String(r.document_count),
      ...(byItem ? { quantity: toDecimal(r.quantity).toFixed(2) } : {}),
      amount: money(r.amount),
      share: percent(toDecimal(r.amount), total),
    },
    links:
      r.group_key && p.group === "customer"
        ? { name: `/o/${ctx.orgSlug}/sales/customers/${r.group_key}` }
        : r.group_key && byItem
          ? { name: `/o/${ctx.orgSlug}/items/${r.group_key}` }
          : undefined,
  }));
  if (rows.length) {
    rows.push({
      type: "total",
      cells: { name: "Total", count: String(data.reduce((n, r) => n + Number(r.document_count), 0)), ...(byItem ? { quantity: null } : {}), amount: money(total), share: null },
    });
  }
  return {
    title: `Sales by ${groupLabel.toLowerCase()}`,
    subtitle: `${rangeLabel(p.range)} · ${byItem ? "Accrual basis" : basisLabel({ ...p, basis })} · Net of VAT`,
    currency: ctx.currency,
    columns: [
      { key: "name", label: groupLabel, kind: "text" },
      { key: "count", label: "Invoices", kind: "number" },
      ...(byItem ? [{ key: "quantity", label: "Quantity", kind: "number" as const }] : []),
      { key: "amount", label: "Sales", kind: "money" },
      { key: "share", label: "% of sales", kind: "percent" },
    ],
    rows,
    empty: "No sales in this period.",
    notes: [
      "Sales are income from invoices less credit notes, excluding VAT.",
      ...(byItem && p.basis === "cash" ? ["Sales by item are always on the accrual basis."] : []),
    ],
  };
}

export const EXPENSE_GROUPS = [
  { key: "account", label: "Category" },
  { key: "vendor", label: "Vendor" },
  { key: "month", label: "Month" },
] as const;

export async function expensesReport(ctx: BuildContext, p: ReportParams): Promise<ReportModel> {
  const data = unwrap(
    await ctx.supabase
      .rpc("expenses_by", { p_organization_id: ctx.organizationId, p_from: p.range.from, p_to: p.range.to, p_group: p.group, p_basis: p.basis })
      .select("group_key, label, document_count, amount::text"),
  );
  const total = sum(data.map((r) => r.amount));
  const groupLabel = EXPENSE_GROUPS.find((g) => g.key === p.group)?.label ?? "Category";
  const rows: ReportRow[] = data.map((r) => ({
    cells: {
      name: p.group === "month" ? monthLabel(r.label ?? r.group_key ?? "") : (r.label ?? "No vendor (journals)"),
      count: String(r.document_count),
      amount: money(r.amount),
      share: percent(toDecimal(r.amount), total),
    },
    links:
      r.group_key && p.group === "vendor"
        ? { name: `/o/${ctx.orgSlug}/purchases/vendors/${r.group_key}` }
        : r.group_key && p.group === "account"
          ? { name: `/o/${ctx.orgSlug}/reports/account-transactions?${paramsQuery(p, { preset: "custom", from: p.range.from, to: p.range.to, account: r.group_key, group: null })}` }
          : undefined,
  }));
  if (rows.length) rows.push({ type: "total", cells: { name: "Total", count: null, amount: money(total), share: null } });
  return {
    title: `Expenses by ${groupLabel.toLowerCase()}`,
    subtitle: `${rangeLabel(p.range)} · ${basisLabel(p)}`,
    currency: ctx.currency,
    columns: [
      { key: "name", label: groupLabel, kind: "text" },
      { key: "count", label: "Transactions", kind: "number" },
      { key: "amount", label: "Amount", kind: "money" },
      { key: "share", label: "% of expenses", kind: "percent" },
    ],
    rows,
    empty: "No expenses in this period.",
    notes: ["Expenses are the expense accounts from bills, expenses, vendor credits and journals, excluding claimable input VAT."],
  };
}

// ---------------------------------------------------------------------------------------------
// General ledger, account transactions, journal report
// ---------------------------------------------------------------------------------------------

export async function generalLedger(ctx: BuildContext, p: ReportParams): Promise<ReportModel> {
  const data = unwrap(
    await ctx.supabase
      .rpc("account_summary", { p_organization_id: ctx.organizationId, p_from: p.range.from, p_to: p.range.to })
      .select("account_id, code, name, account_type, opening_balance::text, debit::text, credit::text, closing_balance::text"),
  );
  const rows: ReportRow[] = data.map((r) => ({
    cells: {
      account: `${r.code} ${r.name}`,
      opening: money(r.opening_balance),
      debit: money(r.debit),
      credit: money(r.credit),
      closing: money(r.closing_balance),
    },
    links: { account: `/o/${ctx.orgSlug}/reports/account-transactions?${paramsQuery(p, { account: r.account_id })}` },
  }));
  if (rows.length) {
    rows.push({
      type: "total",
      cells: { account: "Total", opening: null, debit: money(sum(data.map((r) => r.debit))), credit: money(sum(data.map((r) => r.credit))), closing: null },
    });
  }
  return {
    title: "General ledger",
    subtitle: rangeLabel(p.range),
    currency: ctx.currency,
    columns: [
      { key: "account", label: "Account", kind: "text" },
      { key: "opening", label: "Opening", kind: "money" },
      { key: "debit", label: "Debits", kind: "money" },
      { key: "credit", label: "Credits", kind: "money" },
      { key: "closing", label: "Closing", kind: "money" },
    ],
    rows,
    empty: "No transactions in this period.",
    notes: ["Balances are debit minus credit. Debits and credits include reversals of edited or voided documents. Open an account for its transactions."],
  };
}

type LedgerLine = {
  journal_entry_id: string;
  entry_kind: string;
  entry_date: string;
  document_id: string;
  document_type: Parameters<typeof documentHref>[1];
  number: string | null;
  contact_name: string | null;
  description: string | null;
  code: string;
  name: string;
  debit: string;
  credit: string;
};

async function ledgerLines(ctx: BuildContext, p: ReportParams, accountId: string | null) {
  return fetchAll<LedgerLine>((from, to) =>
    ctx.supabase
      .rpc("ledger_lines", { p_organization_id: ctx.organizationId, p_from: p.range.from, p_to: p.range.to, p_account_id: accountId ?? undefined })
      .select("journal_entry_id, entry_kind, entry_date, document_id, document_type, number, contact_name, description, code, name, debit::text, credit::text")
      .range(from, to),
  );
}

const documentLabel = (l: LedgerLine) =>
  `${l.number ?? DOCUMENT_TYPE_LABELS[l.document_type] ?? "Document"}${l.entry_kind === "reversal" ? " (reversal)" : ""}`;

export async function accountTransactions(ctx: BuildContext, p: ReportParams): Promise<ReportModel> {
  const columns: ReportModel["columns"] = [
    { key: "date", label: "Date", kind: "text" },
    { key: "document", label: "Document", kind: "text" },
    { key: "contact", label: "Contact", kind: "text" },
    { key: "description", label: "Description", kind: "text" },
    { key: "debit", label: "Debit", kind: "money" },
    { key: "credit", label: "Credit", kind: "money" },
    { key: "balance", label: "Balance", kind: "money" },
  ];
  if (!p.accountId) {
    return { title: "Account transactions", subtitle: rangeLabel(p.range), currency: ctx.currency, columns, rows: [], empty: "Choose an account." };
  }
  const [{ data: account }, summary, lines] = await Promise.all([
    ctx.supabase.from("accounts").select("code, name").eq("id", p.accountId).maybeSingle(),
    ctx.supabase
      .rpc("account_summary", { p_organization_id: ctx.organizationId, p_from: p.range.from, p_to: p.range.to })
      .select("account_id, opening_balance::text")
      .eq("account_id", p.accountId)
      .maybeSingle(),
    ledgerLines(ctx, p, p.accountId),
  ]);
  let balance = toDecimal(summary.data?.opening_balance ?? "0");
  const rows: ReportRow[] = [
    { type: "subtotal", cells: { date: formatDate(p.range.from), document: null, contact: null, description: "Opening balance", debit: null, credit: null, balance: money(balance) } },
  ];
  for (const l of lines) {
    balance = balance.plus(toDecimal(l.debit)).minus(toDecimal(l.credit));
    rows.push({
      cells: {
        date: l.entry_date,
        document: documentLabel(l),
        contact: l.contact_name,
        description: l.description,
        debit: toDecimal(l.debit).isZero() ? null : money(l.debit),
        credit: toDecimal(l.credit).isZero() ? null : money(l.credit),
        balance: money(balance),
      },
      links: { document: documentHref(ctx.orgSlug, l.document_type, l.document_id) },
    });
  }
  rows.push({
    type: "total",
    cells: {
      date: formatDate(p.range.to),
      document: null,
      contact: null,
      description: "Closing balance",
      debit: money(sum(lines.map((l) => l.debit))),
      credit: money(sum(lines.map((l) => l.credit))),
      balance: money(balance),
    },
  });
  return {
    title: account ? `${account.code} ${account.name}` : "Account transactions",
    subtitle: `${rangeLabel(p.range)} · Balance is debit minus credit`,
    currency: ctx.currency,
    columns,
    rows,
  };
}

export async function journalReport(ctx: BuildContext, p: ReportParams): Promise<ReportModel> {
  const lines = await ledgerLines(ctx, p, null);
  const rows: ReportRow[] = [];
  let entry: string | null = null;
  for (const l of lines) {
    if (l.journal_entry_id !== entry) {
      entry = l.journal_entry_id;
      rows.push({
        type: "section",
        cells: {
          date: l.entry_date,
          document: documentLabel(l),
          account: [DOCUMENT_TYPE_LABELS[l.document_type], l.contact_name].filter(Boolean).join(" · "),
          debit: null,
          credit: null,
        },
        links: { document: documentHref(ctx.orgSlug, l.document_type, l.document_id) },
      });
    }
    rows.push({
      depth: 1,
      cells: {
        date: null,
        document: null,
        account: `${l.code} ${l.name}${l.description ? ` — ${l.description}` : ""}`,
        debit: toDecimal(l.debit).isZero() ? null : money(l.debit),
        credit: toDecimal(l.credit).isZero() ? null : money(l.credit),
      },
    });
  }
  if (lines.length) {
    rows.push({ type: "total", cells: { date: null, document: null, account: "Total", debit: money(sum(lines.map((l) => l.debit))), credit: money(sum(lines.map((l) => l.credit))) } });
  }
  return {
    title: "Journal report",
    subtitle: rangeLabel(p.range),
    currency: ctx.currency,
    columns: [
      { key: "date", label: "Date", kind: "text" },
      { key: "document", label: "Document", kind: "text" },
      { key: "account", label: "Account", kind: "text" },
      { key: "debit", label: "Debit", kind: "money" },
      { key: "credit", label: "Credit", kind: "money" },
    ],
    rows,
    empty: "No journal entries in this period.",
  };
}
