import { cn } from "@/lib/utils";
import { formatMoney, toDecimal, type MoneyInput } from "@/lib/money";

// Right-aligned, tabular amount. Negative values in parentheses are common in reports,
// but here we keep the minus sign for clarity.
export function Money({
  value,
  currency = "PHP",
  className,
  blankZero = false,
}: {
  value: MoneyInput;
  currency?: string;
  className?: string;
  blankZero?: boolean;
}) {
  const amount = toDecimal(value);
  if (blankZero && amount.isZero()) return <span className={cn("tabular-nums", className)} />;
  return (
    <span className={cn("tabular-nums", amount.isNegative() && !amount.isZero() && "text-destructive", className)}>
      {formatMoney(amount, currency)}
    </span>
  );
}
