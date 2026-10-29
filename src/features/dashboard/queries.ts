import "server-only";
import { createClient } from "@/lib/supabase/server";
import { sum, toDecimal } from "@/lib/money";
import type { AccountRow } from "@/features/accountant/accounts/queries";

export const PERIOD_OPTIONS = [3, 6, 12] as const;
export type PeriodMonths = (typeof PERIOD_OPTIONS)[number];

export function parsePeriod(value: string | undefined, fallback: PeriodMonths): PeriodMonths {
  const n = Number(value);
  return (PERIOD_OPTIONS as readonly number[]).includes(n) ? (n as PeriodMonths) : fallback;
}

// First day of the month `months - 1` months before today, and today (both ISO dates).
export function periodRange(months: number, today = new Date()) {
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - (months - 1), 1));
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { from: iso(start), to: iso(today) };
}

function dayBefore(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export type CashFlowPoint = { month: string; balance: string; cashIn: string; cashOut: string; openingBalances: string };

// Month-end cash balances: the balance before the range plus each month's net movement.
export async function getCashFlow(organizationId: string, months: PeriodMonths) {
  const supabase = await createClient();
  const { from, to } = periodRange(months);
  const [{ data: opening }, { data: rows }] = await Promise.all([
    supabase.rpc("cash_balance", { p_organization_id: organizationId, p_as_of: dayBefore(from) }).select("balance::text").single(),
    supabase.rpc("dashboard_monthly", { p_organization_id: organizationId, p_from: from, p_to: to }).select("month, cash_in::text, cash_out::text, opening_balances::text"),
  ]);
  const start = toDecimal(opening?.balance ?? "0");
  const points: CashFlowPoint[] = [];
  for (const r of rows ?? []) {
    const previous = points.length ? toDecimal(points[points.length - 1].balance) : start;
    points.push({
      month: r.month,
      cashIn: r.cash_in,
      cashOut: r.cash_out,
      openingBalances: r.opening_balances,
      balance: previous.plus(toDecimal(r.cash_in)).minus(toDecimal(r.cash_out)).plus(toDecimal(r.opening_balances)).toFixed(2),
    });
  }
  return {
    from,
    to,
    opening: start.toFixed(2),
    incoming: sum(points.map((p) => p.cashIn)).toFixed(2),
    outgoing: sum(points.map((p) => p.cashOut)).toFixed(2),
    openingBalances: sum(points.map((p) => p.openingBalances)).toFixed(2),
    closing: points.length ? points[points.length - 1].balance : start.toFixed(2),
    points,
  };
}

export type IncomeExpensePoint = { month: string; income: string; expense: string };

export async function getIncomeExpense(organizationId: string, months: PeriodMonths) {
  const supabase = await createClient();
  const { from, to } = periodRange(months);
  const { data } = await supabase
    .rpc("dashboard_monthly", { p_organization_id: organizationId, p_from: from, p_to: to })
    .select("month, income::text, expense::text");
  const points: IncomeExpensePoint[] = (data ?? []).map((r) => ({ month: r.month, income: r.income, expense: r.expense }));
  return {
    points,
    income: sum(points.map((p) => p.income)).toFixed(2),
    expense: sum(points.map((p) => p.expense)).toFixed(2),
  };
}

export type ExpenseSlice = { label: string; code: string | null; amount: string };

// The five largest expense accounts in the period, the rest folded into "Other".
export async function getTopExpenses(organizationId: string, months: PeriodMonths) {
  const supabase = await createClient();
  const { from, to } = periodRange(months);
  const { data } = await supabase
    .rpc("expenses_by_account", { p_organization_id: organizationId, p_from: from, p_to: to })
    .select("code, name, amount::text");
  const rows = data ?? [];
  const top: ExpenseSlice[] = rows.slice(0, 5).map((r) => ({ label: r.name, code: r.code, amount: r.amount }));
  const rest = rows.slice(5);
  // The five categorical hues go to the top five; the rest share the neutral "other" slice, which
  // keeps the account's own name when there is only one.
  if (rest.length) {
    const label = rest.length === 1 ? rest[0].name : `Other (${rest.length} accounts)`;
    top.push({ label, code: null, amount: sum(rest.map((r) => r.amount)).toFixed(2) });
  }
  return { total: sum(rows.map((r) => r.amount)).toFixed(2), slices: top };
}

const CASH_SUBTYPES = new Set(["cash", "bank", "e_wallet", "credit_card"]);

// Cash, bank, e-wallet and credit-card accounts with their ledger balances (credit cards shown
// as the amount owed, negative).
export function cashAccounts(accounts: AccountRow[]) {
  return accounts
    .filter((a) => a.isActive && (CASH_SUBTYPES.has(a.accountSubtype) || a.systemKey === "undeposited_funds"))
    .map((a) => ({ id: a.id, code: a.code, name: a.name, subtype: a.accountSubtype, balance: toDecimal(a.balance).toFixed(2) }));
}
