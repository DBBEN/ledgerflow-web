"use client";

import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { formatCompactMoney } from "@/lib/money";
import type { IncomeExpensePoint } from "../queries";
import { ChartTooltipBox, monthLabel, plot } from "./chart-utils";

const config = {
  income: { label: "Income", color: "var(--chart-1)" },
  expense: { label: "Expenses", color: "var(--chart-2)" },
} satisfies ChartConfig;

// Grouped monthly bars on one axis (validated blue/orange pair, 2px gap, 4px rounded tops).
export function IncomeExpenseChart({ points, currency }: { points: IncomeExpensePoint[]; currency: string }) {
  const data = points.map((p) => ({ ...p, incomeValue: plot(p.income), expenseValue: plot(p.expense) }));
  return (
    <ChartContainer config={config} className="aspect-auto h-64 w-full">
      <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 4 }} barGap={2} barCategoryGap="24%" accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} tickFormatter={(m: string) => monthLabel(m)} minTickGap={8} />
        <YAxis tickLine={false} axisLine={false} width={64} tickFormatter={(v: number) => formatCompactMoney(String(v), currency)} />
        <Tooltip
          cursor={{ fill: "var(--muted)", opacity: 0.6 }}
          content={({ active, payload }) => {
            const p = active ? (payload?.[0]?.payload as IncomeExpensePoint | undefined) : undefined;
            if (!p) return null;
            return (
              <ChartTooltipBox
                title={monthLabel(p.month, true)}
                currency={currency}
                rows={[
                  { label: "Income", value: p.income, color: "var(--chart-1)" },
                  { label: "Expenses", value: p.expense, color: "var(--chart-2)" },
                ]}
              />
            );
          }}
        />
        <Bar dataKey="incomeValue" name="Income" fill="var(--color-income)" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
        <Bar dataKey="expenseValue" name="Expenses" fill="var(--color-expense)" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
      </BarChart>
    </ChartContainer>
  );
}
