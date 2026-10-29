import type { Metadata } from "next";
import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { can, getOrgContext, requireAccess } from "@/lib/org-context";
import { ACCESS } from "@/lib/access";
import { listTransfers } from "@/features/banking/queries";

export const metadata: Metadata = { title: "Transfers" };

export default async function TransfersPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  requireAccess(context, ACCESS.bankTransactions);
  const transfers = await listTransfers(context.organization.id);
  const currency = context.organization.base_currency;

  return (
    <>
      <PageHeader
        title="Transfers"
        description="Money moved between your own accounts: deposits, e-wallet top-ups, credit card payments."
        actions={
          can(context, "banking.transactions.manage") ? (
            <Button asChild>
              <Link href={`/o/${orgSlug}/banking/transfers/new`}>
                <PlusIcon />
                New transfer
              </Link>
            </Button>
          ) : null
        }
      />
      {transfers.length === 0 ? (
        <EmptyState title="No transfers yet" description="Record money moved between your bank, e-wallet, card and cash accounts." />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Number</TableHead>
                <TableHead>From</TableHead>
                <TableHead>To</TableHead>
                <TableHead className="hidden md:table-cell">Notes</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {transfers.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="tabular-nums">{t.document_date}</TableCell>
                  <TableCell>
                    <Link className="font-mono text-xs text-primary hover:underline" href={`/o/${orgSlug}/banking/transfers/${t.id}`}>
                      {t.number}
                    </Link>
                  </TableCell>
                  <TableCell>{t.from?.name}</TableCell>
                  <TableCell>{t.to?.name}</TableCell>
                  <TableCell className="hidden max-w-60 truncate text-muted-foreground md:table-cell">{t.notes ?? t.reference}</TableCell>
                  <TableCell className="text-right">
                    <Money value={t.total} currency={currency} />
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={t.status} />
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
