"use client";

import { Cell, Pie, PieChart, Tooltip } from "recharts";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { formatMoney, toDecimal } from "@/lib/money";
import type { ExpenseSlice } from "../queries";
import { ChartTooltipBox, plot } from "./chart-utils";

const config = {} satisfies ChartConfig;

// Ranked slices take the categorical hues in fixed order; "Other" is always the neutral gray.
function sliceColor(slice: ExpenseSlice, index: number) {
  return slice.code ? `var(--chart-${index + 1})` : "var(--chart-other)";
}

function share(amount: string, total: string) {
  const t = toDecimal(total);
  return t.isZero()
    ? "0"
    : toDecimal(amount).div(t).times(100).toDecimalPlaces(0).toString();
}

// Donut with the total in the middle and a legend that carries every name, amount and share, so
// identity never depends on color alone. Slices are separated by a 2px ring in the card color.
export function TopExpensesChart({
  slices,
  total,
  currency,
}: {
  slices: ExpenseSlice[];
  total: string;
  currency: string;
}) {
  const data = slices.map((s, i) => ({
    ...s,
    value: plot(s.amount),
    color: sliceColor(s, i),
  }));
  return (
    <div className="@container">
      <div className="grid items-center gap-6 @md:grid-cols-[11rem_1fr]">
        <div className="relative mx-auto size-44">
          <ChartContainer config={config} className="aspect-square size-44">
            <PieChart accessibilityLayer>
              <Tooltip
                content={({ active, payload }) => {
                  const s = active
                    ? (payload?.[0]?.payload as
                        (typeof data)[number] | undefined)
                    : undefined;
                  if (!s) return null;
                  return (
                    <ChartTooltipBox
                      title={`${share(s.amount, total)}% of expenses`}
                      currency={currency}
                      rows={[
                        { label: s.label, value: s.amount, color: s.color },
                      ]}
                    />
                  );
                }}
              />
              <Pie
                data={data}
                dataKey="value"
                nameKey="label"
                innerRadius="72%"
                outerRadius="100%"
                startAngle={90}
                endAngle={-270}
                stroke="var(--card)"
                strokeWidth={2}
                isAnimationActive={false}
              >
                {data.map((s) => (
                  <Cell key={s.label} fill={s.color} />
                ))}
              </Pie>
            </PieChart>
          </ChartContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-xs text-muted-foreground">All expenses</span>
            <span className="text-sm font-semibold tabular-nums">
              {formatMoney(total, currency)}
            </span>
          </div>
        </div>

        <ul className="min-w-0 space-y-3 text-sm" aria-label="Top expenses">
          {data.map((s) => (
            <li key={s.label} className="flex items-center gap-2">
              <span
                className="size-2.5 shrink-0 rounded-[3px]"
                style={{ background: s.color }}
                aria-hidden
              />
              <span className="min-w-0 flex-1 truncate" title={s.label}>
                {s.label}
              </span>
              <span className="shrink-0 tabular-nums">
                {formatMoney(s.amount, currency)}
              </span>
              <span className="w-9 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                {share(s.amount, total)}%
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
