import { toDecimal, type Decimal } from "@/lib/money";

// Every report is built into this one shape, which the page, the CSV export and the PDF
// export all render. Money cells are decimal strings with two places; nothing is computed
// while rendering.

export type ColumnKind = "text" | "money" | "number" | "percent";
export type ReportColumn = { key: string; label: string; kind: ColumnKind };

export type RowType = "section" | "row" | "subtotal" | "total";
export type ReportRow = {
  type?: RowType;
  depth?: number;
  cells: Record<string, string | null>;
  // Links per column key (relative app paths).
  links?: Record<string, string>;
};

export type ReportModel = {
  title: string;
  subtitle: string;
  currency: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  notes?: string[];
  // Shown instead of the table when there are no rows.
  empty?: string;
};

export const money = (value: Decimal | string | null | undefined) => toDecimal(value ?? "0").toFixed(2);

export function moneyColumns(columns: { key: string; label: string }[]): ReportColumn[] {
  return columns.map((c) => ({ ...c, kind: "money" as const }));
}

export function percent(part: Decimal, whole: Decimal) {
  return whole.isZero() ? null : part.div(whole).times(100).toFixed(1);
}
