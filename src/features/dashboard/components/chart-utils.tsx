import { formatMoney } from "@/lib/money";

// "2026-03-01" → "Mar" / "Mar 2026"
export function monthLabel(month: string, withYear = false) {
  const d = new Date(`${month}T00:00:00Z`);
  return d.toLocaleDateString("en-PH", { month: "short", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
}

// Recharts needs numbers for geometry. Values are converted only for plotting; every number a
// person reads is formatted from the original decimal string.
export function plot(value: string) {
  return Number(value);
}

type TooltipRow = { label: string; value: string; color: string };

export function ChartTooltipBox({ title, rows, currency }: { title: string; rows: TooltipRow[]; currency: string }) {
  return (
    <div className="min-w-40 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <div className="mb-1 font-medium">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="size-2 rounded-[2px]" style={{ background: r.color }} />
            {r.label}
          </span>
          <span className="font-medium tabular-nums">{formatMoney(r.value, currency)}</span>
        </div>
      ))}
    </div>
  );
}
