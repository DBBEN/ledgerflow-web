"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { nullableArg } from "@/lib/supabase/rpc-args";
import { fiscalMonths, toGrid, toRpcLines, type BudgetGrid } from "./grid";
import { newBudgetSchema } from "./schemas";

const base = (orgSlug: string) => `/o/${orgSlug}/accountant/budgets`;

// Creates a budget, empty or with last fiscal year's actual income and expenses per month.
export async function createBudget(orgSlug: string, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(newBudgetSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const months = fiscalMonths(parsed.data.fiscalYearStart);
  let lines: ReturnType<typeof toRpcLines> = [];
  if (parsed.data.startFrom === "last_year") {
    const lastYear = fiscalMonths(`${Number(months[0].slice(0, 4)) - 1}${months[0].slice(4)}`);
    const lastDay = new Date(Date.UTC(Number(months[0].slice(0, 4)), Number(months[0].slice(5, 7)) - 1, 0)).toISOString().slice(0, 10);
    const { data, error } = await supabase.rpc("account_monthly_actuals", { p_organization_id: organization.id, p_from: lastYear[0], p_to: lastDay }).select("account_id, period_start, amount::text");
    if (error) return fail(error);
    lines = toRpcLines(toGrid(data ?? [], months, 1), months);
  }
  const { data, error } = await supabase.rpc("save_budget", {
    p_organization_id: organization.id,
    p_budget_id: nullableArg<string>(null),
    p_budget: { name: parsed.data.name, fiscal_year_start: parsed.data.fiscalYearStart },
    p_lines: lines,
  });
  if (error) return fail(error);
  revalidatePath(base(orgSlug));
  redirect(`${base(orgSlug)}/${data.id}`);
}

export async function saveBudget(
  orgSlug: string,
  budgetId: string,
  input: { name: string; fiscalYearStart: string; notes: string; grid: BudgetGrid },
): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_budget", {
    p_organization_id: organization.id,
    p_budget_id: budgetId,
    p_budget: { name: input.name, fiscal_year_start: input.fiscalYearStart, notes: input.notes },
    p_lines: toRpcLines(input.grid, fiscalMonths(input.fiscalYearStart)),
  });
  if (error) return fail(error);
  revalidatePath(base(orgSlug), "layout");
  return { ok: true, data: undefined };
}

export async function deleteBudget(orgSlug: string, budgetId: string): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_budget", { p_budget_id: budgetId });
  if (error) return fail(error);
  revalidatePath(base(orgSlug));
  redirect(base(orgSlug));
}
