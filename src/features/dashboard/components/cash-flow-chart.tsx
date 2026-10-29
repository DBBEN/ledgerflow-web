"use client";

import { Area, AreaChart, CartesianGrid, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { formatCompactMoney } from "@/lib/money";
import type { CashFlowPoint } from "../queries";
import { ChartTooltipBox, monthLabel, plot } from "./chart-utils";

const config = { balance: { label: "Cash balance", color: "var(--chart-1)" } } satisfies ChartConfig;

// Month-end cash balance: one series, a 2px line over a 10% wash, crosshair tooltip.
export function CashFlowChart({ points, currency }: { points: CashFlowPoint[]; currency: string }) {
  const data = points.map((p) => ({ ...p, value: plot(p.balance) }));
  const hasNegative = data.some((d) => d.value < 0);

  return (
    <ChartContainer config={config} className="aspect-auto h-64 w-full">
      <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 4 }} accessibilityLayer>
        <defs>
          <linearGradient id="cash-wash" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-balance)" stopOpacity={0.14} />
            <stop offset="100%" stopColor="var(--color-balance)" stopOpacity={0.04} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="0" />
        <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} tickFormatter={(m: string) => monthLabel(m)} minTickGap={16} />
        <YAxis tickLine={false} axisLine={false} width={64} tickFormatter={(v: number) => formatCompactMoney(String(v), currency)} />
        {hasNegative ? <ReferenceLine y={0} stroke="var(--border)" /> : null}
        <Tooltip
          cursor={{ stroke: "var(--border)", strokeWidth: 1 }}
          content={({ active, payload }) => {
            const p = active ? (payload?.[0]?.payload as (CashFlowPoint & { value: number }) | undefined) : undefined;
            if (!p) return null;
            return (
              <ChartTooltipBox
                title={`End of ${monthLabel(p.month, true)}`}
                currency={currency}
                rows={[
                  { label: "Balance", value: p.balance, color: "var(--chart-1)" },
                  { label: "Money in", value: p.cashIn, color: "transparent" },
                  { label: "Money out", value: p.cashOut, color: "transparent" },
                ]}
              />
            );
          }}
        />
        <Area
          dataKey="value"
          type="monotone"
          stroke="var(--color-balance)"
          strokeWidth={2}
          fill="url(#cash-wash)"
          dot={{ r: 3, strokeWidth: 2, fill: "var(--card)" }}
          activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--card)", fill: "var(--color-balance)" }}
          baseValue={hasNegative ? 0 : "dataMin"}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartContainer>
  );
}
