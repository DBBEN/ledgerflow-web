import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { cn } from "@/lib/utils";
import { firstCellSpan, type ReportColumn, type ReportModel, type ReportRow } from "../model";

const ROW_STYLES: Record<NonNullable<ReportRow["type"]>, string> = {
  section: "bg-muted/40 font-medium hover:bg-muted/40",
  row: "",
  subtotal: "font-medium",
  total: "border-t-2 font-semibold",
};

function Cell({ column, row, currency, first, span = 1 }: { column: ReportColumn; row: ReportRow; currency: string; first: boolean; span?: number }) {
  const value = row.cells[column.key];
  const href = row.links?.[column.key];
  let content: React.ReactNode = value;
  if (value !== null && value !== undefined) {
    if (column.kind === "money") content = <Money value={value} currency={currency} />;
    else if (column.kind === "percent") content = <span className="tabular-nums">{value}%</span>;
    else if (column.kind === "number") content = <span className="tabular-nums">{value}</span>;
  }
  if (href && content !== null && content !== undefined) {
    content = (
      <Link href={href} className="hover:underline">
        {content}
      </Link>
    );
  }
  const numeric = column.kind !== "text";
  return (
    <TableCell
      colSpan={span > 1 ? span : undefined}
      className={cn(numeric && "text-right", first && (span > 1 || !column.nowrap) && "whitespace-normal")}
      style={first && row.depth ? { paddingLeft: `${0.5 + row.depth * 1.25}rem` } : undefined}
    >
      {content}
    </TableCell>
  );
}

export function ReportTable({ model }: { model: ReportModel }) {
  if (model.rows.length === 0) return <EmptyState title="Nothing to show" description={model.empty ?? "No data for these filters."} />;
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            {model.columns.map((c) => (
              <TableHead key={c.key} className={cn(c.kind !== "text" && "text-right", "whitespace-nowrap")}>
                {c.label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {model.rows.map((row, i) => {
            const span = firstCellSpan(row, model.columns);
            return (
              <TableRow key={i} className={ROW_STYLES[row.type ?? "row"]}>
                {model.columns.map((c, j) =>
                  j > 0 && j < span ? null : <Cell key={c.key} column={c} row={row} currency={model.currency} first={j === 0} span={j === 0 ? span : 1} />,
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

export function ReportNotes({ notes }: { notes?: string[] }) {
  if (!notes?.length) return null;
  return (
    <ul className="mt-4 space-y-1 text-xs text-muted-foreground">
      {notes.map((n) => (
        <li key={n}>{n}</li>
      ))}
    </ul>
  );
}
