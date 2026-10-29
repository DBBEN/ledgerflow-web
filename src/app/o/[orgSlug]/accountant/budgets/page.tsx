import type { Metadata } from "next";
import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { ACCESS } from "@/lib/access";
import { getOrgContext, requireAccess } from "@/lib/org-context";
import { orgToday } from "@/features/reports/params";
import { listBudgets } from "@/features/accountant/budgets/queries";
import { fiscalYearLabel, fiscalYearStartOf } from "@/features/accountant/budgets/grid";
import { NewBudgetDialog } from "@/features/accountant/budgets/components/new-budget-dialog";

export const metadata: Metadata = { title: "Budgets" };

export default async function BudgetsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  requireAccess(context, ACCESS.budgets);
  const { organization } = context;
  const budgets = await listBudgets(organization.id);
  const current = fiscalYearStartOf(orgToday(organization.timezone), organization.fiscal_year_start_month);
  const year = (offset: number) => `${Number(current.slice(0, 4)) + offset}${current.slice(4)}`;
  const fiscalYears = [year(0), year(1), year(-1)];
  const currency = organization.base_currency;
  const today = orgToday(organization.timezone);
  // The budget's fiscal year up to today (or all of it, when it is over or hasn't started).
  const reportHref = (id: string, start: string) => {
    const end = lastDay(start);
    const to = start <= today && today < end ? today : end;
    return `/o/${orgSlug}/reports/budget-vs-actual?budget=${id}&preset=custom&from=${start}&to=${to}`;
  };

  return (
    <>
      <PageHeader
        title="Budgets"
        description="Plan income and expenses by month, then compare them with the books in the Budget vs actual report."
        actions={<NewBudgetDialog orgSlug={orgSlug} fiscalYears={fiscalYears} />}
      />
      {budgets.length === 0 ? (
        <EmptyState title="No budgets yet" description="Start one from last year's figures and adjust it." />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Fiscal year</TableHead>
                <TableHead className="text-right">Income</TableHead>
                <TableHead className="text-right">Expenses</TableHead>
                <TableHead className="text-right">Net profit</TableHead>
                <TableHead className="hidden w-40 sm:table-cell" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {budgets.map((b) => (
                <TableRow key={b.id}>
                  <TableCell>
                    <Link href={`/o/${orgSlug}/accountant/budgets/${b.id}`} className="font-medium hover:underline">
                      {b.name}
                    </Link>
                  </TableCell>
                  <TableCell>{fiscalYearLabel(b.fiscalYearStart)}</TableCell>
                  <TableCell className="text-right"><Money value={b.income} currency={currency} /></TableCell>
                  <TableCell className="text-right"><Money value={b.expenses} currency={currency} /></TableCell>
                  <TableCell className="text-right"><Money value={b.net} currency={currency} /></TableCell>
                  <TableCell className="hidden text-right sm:table-cell">
                    <Link className="text-sm text-primary hover:underline" href={reportHref(b.id, b.fiscalYearStart)}>
                      Budget vs actual
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

// The last day of the fiscal year starting on `start`.
function lastDay(start: string) {
  const d = new Date(`${start}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  d.setUTCDate(0);
  return d.toISOString().slice(0, 10);
}
