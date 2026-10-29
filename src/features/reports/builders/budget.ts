import "server-only";
import { sum, toDecimal, type Decimal } from "@/lib/money";
import { fiscalYearLabel } from "@/features/accountant/budgets/grid";
import { unwrap, type BuildContext } from "../context";
import { money, percent, type ReportModel, type ReportRow } from "../model";
import { rangeLabel } from "../periods";
import { paramsQuery, type ReportParams } from "../params";

type Line = { account_id: string; code: string; name: string; account_type: string; budget: string; actual: string };

export async function budgetOptions(ctx: BuildContext) {
  const data = unwrap(
    await ctx.supabase.from("budgets").select("id, name, fiscal_year_start").eq("organization_id", ctx.organizationId).order("fiscal_year_start", { ascending: false }),
  );
  return (data ?? []).map((b) => ({ value: b.id, label: `${b.name} (${fiscalYearLabel(b.fiscal_year_start)})`, fiscalYearStart: b.fiscal_year_start }));
}

// Budget vs actual: per income and expense account, the budget for the months the period
// touches, the actual figures from the ledger, the difference and actual as % of budget. A
// favourable difference is positive (more income, less expense than planned).
export async function budgetVsActual(ctx: BuildContext, p: ReportParams): Promise<ReportModel> {
  const options = await budgetOptions(ctx);
  const chosen =
    options.find((b) => b.value === p.budgetId) ??
    options.find((b) => b.fiscalYearStart <= p.range.from && p.range.from < `${Number(b.fiscalYearStart.slice(0, 4)) + 1}${b.fiscalYearStart.slice(4)}`) ??
    options[0];
  const columns = [
    { key: "account", label: "Account", kind: "text" as const },
    { key: "budget", label: "Budget", kind: "money" as const },
    { key: "actual", label: "Actual", kind: "money" as const },
    { key: "difference", label: "Difference", kind: "money" as const },
    { key: "percent", label: "% of budget", kind: "percent" as const },
  ];
  const base = { title: "Budget vs actual", currency: ctx.currency, columns };
  if (!chosen) {
    return { ...base, subtitle: rangeLabel(p.range), rows: [], empty: "There are no budgets yet. Create one under Accountant › Budgets." };
  }

  const lines = (unwrap(
    await ctx.supabase
      .rpc("budget_vs_actual", { p_organization_id: ctx.organizationId, p_budget_id: chosen.value, p_from: p.range.from, p_to: p.range.to })
      .select("account_id, code, name, account_type, budget::text, actual::text"),
  ) ?? []) as Line[];

  const rows: ReportRow[] = [];
  const link = (id: string) =>
    `/o/${ctx.orgSlug}/reports/account-transactions?${paramsQuery(p, { account: id, budget: null })}`;
  const section = (type: "income" | "expense", label: string) => {
    const items = lines.filter((l) => l.account_type === type);
    const totals = { budget: sum(items.map((l) => l.budget)), actual: sum(items.map((l) => l.actual)) };
    if (items.length === 0) return totals;
    rows.push({ type: "section", cells: { account: label } });
    for (const l of items) {
      rows.push({ depth: 1, cells: cellsFor(`${l.code} ${l.name}`, toDecimal(l.budget), toDecimal(l.actual), type), links: { account: link(l.account_id) } });
    }
    rows.push({ type: "subtotal", cells: cellsFor(`Total ${label.toLowerCase()}`, totals.budget, totals.actual, type) });
    return totals;
  };
  const income = section("income", "Income");
  const expense = section("expense", "Expenses");
  if (lines.length) {
    rows.push({ type: "total", cells: cellsFor("Net profit", income.budget.minus(expense.budget), income.actual.minus(expense.actual), "income") });
  }

  return {
    ...base,
    subtitle: `${chosen.label} · ${rangeLabel(p.range)}`,
    rows,
    empty: "Nothing budgeted or booked in this period.",
    notes: [
      "Budgets are monthly: a period that starts or ends inside a month counts that month's whole budget.",
      "Difference is favourable when positive: income above budget, expenses below it. Actual figures are on the accrual basis.",
    ],
  };
}

function cellsFor(label: string, budget: Decimal, actual: Decimal, type: "income" | "expense") {
  const difference = type === "income" ? actual.minus(budget) : budget.minus(actual);
  return { account: label, budget: money(budget), actual: money(actual), difference: money(difference), percent: percent(actual, budget) };
}
