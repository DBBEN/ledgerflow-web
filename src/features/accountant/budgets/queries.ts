import "server-only";
import { createClient } from "@/lib/supabase/server";
import { sum } from "@/lib/money";

export async function listBudgets(organizationId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("budgets")
    .select("id, name, fiscal_year_start, budget_lines(amount::text, accounts(account_type))")
    .eq("organization_id", organizationId)
    .order("fiscal_year_start", { ascending: false })
    .order("name");
  if (error) throw error;
  return (data ?? []).map((b) => {
    const of = (type: string) => sum(b.budget_lines.filter((l) => l.accounts?.account_type === type).map((l) => l.amount));
    const income = of("income");
    const expenses = of("expense");
    return { id: b.id, name: b.name, fiscalYearStart: b.fiscal_year_start, income, expenses, net: income.minus(expenses) };
  });
}

export async function getBudget(organizationId: string, budgetId: string) {
  const supabase = await createClient();
  const [{ data: budget }, { data: lines }, { data: accounts }] = await Promise.all([
    supabase.from("budgets").select("id, name, fiscal_year_start, notes").eq("organization_id", organizationId).eq("id", budgetId).maybeSingle(),
    supabase.from("budget_lines").select("account_id, period_start, amount::text").eq("budget_id", budgetId),
    supabase
      .from("accounts")
      .select("id, code, name, account_type, is_active")
      .eq("organization_id", organizationId)
      .in("account_type", ["income", "expense"])
      .order("code"),
  ]);
  if (!budget) return null;
  const used = new Set((lines ?? []).map((l) => l.account_id));
  return {
    budget,
    lines: lines ?? [],
    // Archived accounts appear only while the budget still has amounts on them.
    accounts: (accounts ?? []).filter((a) => a.is_active || used.has(a.id)),
  };
}
