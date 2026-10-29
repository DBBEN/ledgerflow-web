import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, BarChart3Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { ACCESS } from "@/lib/access";
import { getOrgContext, requireAccess } from "@/lib/org-context";
import { getBudget } from "@/features/accountant/budgets/queries";
import { DeleteBudgetButton } from "@/features/accountant/budgets/components/delete-budget-button";
import { fiscalMonths, fiscalYearLabel, toGrid } from "@/features/accountant/budgets/grid";
import { BudgetEditor } from "@/features/accountant/budgets/components/budget-editor";

export const metadata: Metadata = { title: "Budget" };

export default async function BudgetPage({ params }: { params: Promise<{ orgSlug: string; budgetId: string }> }) {
  const { orgSlug, budgetId } = await params;
  const context = await getOrgContext(orgSlug);
  requireAccess(context, ACCESS.budgets);
  const found = await getBudget(context.organization.id, budgetId);
  if (!found) notFound();
  const { budget, lines, accounts } = found;
  const months = fiscalMonths(budget.fiscal_year_start);

  return (
    <>
      <Link href={`/o/${orgSlug}/accountant/budgets`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeftIcon className="size-4" />
        Budgets
      </Link>
      <PageHeader
        title={budget.name}
        description={`${fiscalYearLabel(budget.fiscal_year_start)} · amounts in ${context.organization.base_currency}, before tax`}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href={`/o/${orgSlug}/reports/budget-vs-actual?budget=${budget.id}&preset=custom&from=${months[0]}&to=${lastDay(months[11])}`}>
                <BarChart3Icon />
                Budget vs actual
              </Link>
            </Button>
            <DeleteBudgetButton orgSlug={orgSlug} budgetId={budget.id} name={budget.name} />
          </>
        }
      />
      <BudgetEditor
        orgSlug={orgSlug}
        budgetId={budget.id}
        name={budget.name}
        notes={budget.notes ?? ""}
        fiscalYearStart={budget.fiscal_year_start}
        accounts={accounts}
        initialGrid={toGrid(lines, months)}
        currency={context.organization.base_currency}
        canEdit
      />
    </>
  );
}

function lastDay(monthStart: string) {
  const d = new Date(`${monthStart}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return d.toISOString().slice(0, 10);
}
