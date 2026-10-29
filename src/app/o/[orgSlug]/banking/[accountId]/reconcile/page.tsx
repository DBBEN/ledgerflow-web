import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeftIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { ReconcileLines, StartReconciliation, UndoReconciliationButton } from "@/features/banking/components/reconcile";
import { getBankAccount, getReconciliationLines, listReconciliations } from "@/features/banking/queries";
import { toStatementBalance } from "@/features/banking/schemas";
import { orgToday } from "@/features/reports/params";
import { addDays, formatDate, monthsIn } from "@/features/reports/periods";

export const metadata: Metadata = { title: "Reconcile" };

const STATUS = { completed: "Reconciled", in_progress: "In progress", undone: "Undone" } as Record<string, string>;

export default async function ReconcilePage({ params }: { params: Promise<{ orgSlug: string; accountId: string }> }) {
  const { orgSlug, accountId } = await params;
  const context = await getOrgContext(orgSlug);
  if (!can(context, "banking.reconciliations.manage")) notFound();
  const account = await getBankAccount(context.organization.id, accountId);
  if (!account) notFound();
  const currency = context.organization.base_currency;
  const history = await listReconciliations(accountId);
  const current = history.find((r) => r.status === "in_progress");
  const lines = current ? await getReconciliationLines(current.id) : [];
  const latestCompleted = history.find((r) => r.status === "completed");
  // Suggest the month end after the last reconciled statement (or last month's end), never
  // after today.
  const today = orgToday(context.organization.timezone);
  const monthEndOf = (date: string) => addDays(monthsIn({ from: date, to: addDays(date, 32) })[1], -1);
  const suggested = latestCompleted ? monthEndOf(addDays(latestCompleted.statement_end_date, 1)) : addDays(`${today.slice(0, 7)}-01`, -1);
  const defaultEndDate = suggested > today ? today : suggested;

  return (
    <>
      <Link href={`/o/${orgSlug}/banking/${accountId}`} className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeftIcon className="size-4" />
        {account.name}
      </Link>
      <PageHeader
        title={`Reconcile ${account.name}`}
        description={
          latestCompleted
            ? `Last reconciled to ${formatDate(latestCompleted.statement_end_date)}.`
            : "Not reconciled yet: the first statement starts from a zero balance, so tick the opening balance too."
        }
      />

      {current ? (
        <ReconcileLines orgSlug={orgSlug} reconciliation={current} lines={lines} subtype={account.account_subtype} currency={currency} />
      ) : (
        <StartReconciliation orgSlug={orgSlug} accountId={accountId} subtype={account.account_subtype} defaultEndDate={defaultEndDate} />
      )}

      {history.filter((r) => r.status !== "in_progress").length ? (
        <section className="mt-8">
          <h2 className="mb-2 text-sm font-semibold text-muted-foreground">History</h2>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Statement ending</TableHead>
                  <TableHead className="text-right">Opening</TableHead>
                  <TableHead className="text-right">Ending</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {history
                  .filter((r) => r.status !== "in_progress")
                  .map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>{formatDate(r.statement_end_date)}</TableCell>
                      <TableCell className="text-right">
                        <Money value={toStatementBalance(r.opening_balance, account.account_subtype)} currency={currency} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={toStatementBalance(r.statement_ending_balance, account.account_subtype)} currency={currency} />
                      </TableCell>
                      <TableCell>
                        <Badge variant={r.status === "completed" ? "default" : "secondary"}>{STATUS[r.status]}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {r.id === latestCompleted?.id && !current ? <UndoReconciliationButton orgSlug={orgSlug} reconciliationId={r.id} /> : null}
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </div>
        </section>
      ) : null}
    </>
  );
}
