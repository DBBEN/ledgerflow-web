import "server-only";
import { sum, toDecimal } from "@/lib/money";
import type { Enums } from "@/lib/db.types";
import { DOCUMENT_TYPE_LABELS, documentHref } from "@/features/documents/paths";
import { fetchAll, type BuildContext } from "../context";
import { money, type ReportColumn, type ReportModel, type ReportRow } from "../model";
import { rangeLabel } from "../periods";
import type { ReportParams } from "../params";

// Sales and expenses by item, transaction by transaction: a heading per item, one row per
// document line (date, number, type, customer or vendor, status, quantity, amount, total), and
// a subtotal per item. Lines without an item are grouped by their description.

type DocType = Enums<"document_type">;
type Line = {
  document_id: string;
  document_type: DocType;
  number: string | null;
  document_date: string;
  due_date: string | null;
  status: Enums<"document_status">;
  contact_id: string | null;
  contact_name: string | null;
  item_id: string | null;
  item_name: string | null;
  account_code?: string | null;
  account_name?: string | null;
  quantity: string;
  amount: string;
  total: string;
};

// What the status means to the reader, per kind of document.
export function statusLabel(type: DocType, status: string, dueDate: string | null, today: string) {
  if (type === "credit_note" || type === "vendor_credit") return status === "closed" ? "Applied" : "Open credit";
  if (type === "expense" || type === "sales_receipt") return "Paid";
  if (status === "paid") return "Paid";
  const overdue = dueDate !== null && dueDate < today;
  if (status === "partially_paid") return overdue ? "Partially paid · overdue" : "Partially paid";
  return overdue ? "Overdue" : "Unpaid";
}

function build(
  ctx: BuildContext,
  p: ReportParams,
  lines: Line[],
  options: { title: string; contactLabel: string; contactPath: string; withAccount: boolean; empty: string; notes: string[] },
): ReportModel {
  const columns: ReportColumn[] = [
    { key: "date", label: "Date", kind: "text", nowrap: true },
    { key: "number", label: "Transaction #", kind: "text" },
    { key: "type", label: "Type", kind: "text" },
    { key: "contact", label: options.contactLabel, kind: "text" },
    { key: "status", label: "Status", kind: "text" },
    ...(options.withAccount ? [{ key: "account", label: "Account", kind: "text" as const }] : []),
    { key: "quantity", label: "Qty", kind: "number" },
    { key: "amount", label: "Amount (excl. VAT)", kind: "money" },
    { key: "total", label: "Total", kind: "money" },
  ];
  const blank = Object.fromEntries(columns.map((c) => [c.key, null])) as Record<string, string | null>;
  const groups = new Map<string, { itemId: string | null; lines: Line[] }>();
  for (const l of lines) {
    const name = l.item_name ?? "(no description)";
    const g = groups.get(name) ?? { itemId: l.item_id, lines: [] };
    g.lines.push(l);
    groups.set(name, g);
  }

  const rows: ReportRow[] = [];
  for (const [name, g] of groups) {
    rows.push({ type: "section", cells: { ...blank, date: name }, links: g.itemId ? { date: `/o/${ctx.orgSlug}/inventory/items/${g.itemId}` } : undefined });
    for (const l of g.lines) {
      rows.push({
        depth: 1,
        cells: {
          ...blank,
          date: l.document_date,
          number: l.number,
          type: DOCUMENT_TYPE_LABELS[l.document_type] ?? l.document_type,
          contact: l.contact_name ?? (l.document_type === "sales_receipt" ? "Walk-in" : ""),
          status: statusLabel(l.document_type, l.status, l.due_date, ctx.today),
          ...(options.withAccount ? { account: l.account_code ? `${l.account_code} ${l.account_name}` : "" } : {}),
          quantity: toDecimal(l.quantity).toString(),
          amount: money(l.amount),
          total: money(l.total),
        },
        links: {
          number: documentHref(ctx.orgSlug, l.document_type, l.document_id),
          ...(l.contact_id ? { contact: `/o/${ctx.orgSlug}/${options.contactPath}/${l.contact_id}` } : {}),
        },
      });
    }
    rows.push({
      type: "subtotal",
      cells: {
        ...blank,
        date: `Total ${name}`,
        quantity: sum(g.lines.map((l) => l.quantity)).toString(),
        amount: money(sum(g.lines.map((l) => l.amount))),
        total: money(sum(g.lines.map((l) => l.total))),
      },
    });
  }
  if (lines.length) {
    rows.push({
      type: "total",
      cells: { ...blank, date: "Total", amount: money(sum(lines.map((l) => l.amount))), total: money(sum(lines.map((l) => l.total))) },
    });
  }
  return {
    title: options.title,
    subtitle: `${rangeLabel(p.range)} · Accrual basis`,
    currency: ctx.currency,
    columns,
    rows,
    empty: options.empty,
    notes: [...options.notes, ...(p.basis === "cash" ? ["The by-item view is always on the accrual basis."] : [])],
  };
}

export async function salesByItem(ctx: BuildContext, p: ReportParams): Promise<ReportModel> {
  const lines = await fetchAll<Line>((from, to) =>
    ctx.supabase
      .rpc("sales_lines_report", { p_organization_id: ctx.organizationId, p_from: p.range.from, p_to: p.range.to })
      .select("document_id, document_type, number, document_date, due_date, status, contact_id, contact_name, item_id, item_name, quantity::text, amount::text, total::text")
      .range(from, to),
  );
  return build(ctx, p, lines, {
    title: "Sales by item",
    contactLabel: "Customer",
    contactPath: "sales/customers",
    withAccount: false,
    empty: "No sales in this period.",
    notes: ["Invoices, sales receipts and credit notes (negative). Total includes VAT; status is as of today."],
  });
}

export async function expensesByItem(ctx: BuildContext, p: ReportParams): Promise<ReportModel> {
  const lines = await fetchAll<Line>((from, to) =>
    ctx.supabase
      .rpc("purchase_lines_report", { p_organization_id: ctx.organizationId, p_from: p.range.from, p_to: p.range.to })
      .select(
        "document_id, document_type, number, document_date, due_date, status, contact_id, contact_name, item_id, item_name, account_code, account_name, quantity::text, amount::text, total::text",
      )
      .range(from, to),
  );
  return build(ctx, p, lines, {
    title: "Expenses by item",
    contactLabel: "Vendor",
    contactPath: "purchases/vendors",
    withAccount: true,
    empty: "No expenses in this period.",
    notes: [
      "Bills, expenses and vendor credits (negative), by item or, for lines without one, by description. Total includes VAT; status is as of today.",
      "Payroll and other journals are not purchases; see Expenses by category.",
    ],
  });
}
