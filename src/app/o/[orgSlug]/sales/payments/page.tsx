import type { Metadata } from "next";
import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { can, getOrgContext } from "@/lib/org-context";
import { listSalesDocuments } from "@/features/sales/documents/queries";
import { PendingReportsList } from "@/features/payment-methods/components/pending-reports-list";

export const metadata: Metadata = { title: "Payments received" };

export default async function PaymentsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  const docs = await listSalesDocuments(context.organization.id, ["customer_payment", "customer_refund"]);
  const base = `/o/${orgSlug}/sales/payments`;

  return (
    <>
      <PageHeader
        title="Payments received"
        description="Customer payments and refunds. Unapplied amounts stay as credits for the customer."
        actions={
          can(context, "sales.documents.post") ? (
            <Button asChild>
              <Link href={`${base}/new`}>
                <PlusIcon />
                Record payment
              </Link>
            </Button>
          ) : null
        }
      />
      <PendingReportsList orgSlug={orgSlug} organizationId={context.organization.id} />
      {docs.length === 0 ? (
        <EmptyState title="No payments yet" description="Record a payment when a customer pays an invoice." />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-28">Date</TableHead>
                <TableHead className="w-32">Number</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead className="hidden md:table-cell">Reference</TableHead>
                <TableHead className="w-24">Status</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Unapplied</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {docs.map((d) => (
                <TableRow key={d.id} className="relative">
                  <TableCell>{d.document_date}</TableCell>
                  <TableCell className="font-mono text-xs">
                    <Link href={`${base}/${d.id}`} className="after:absolute after:inset-0 hover:underline">
                      {d.number}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {d.contacts?.display_name}
                    {d.document_type === "customer_refund" ? <span className="text-xs text-muted-foreground"> · refund</span> : null}
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{d.reference}</TableCell>
                  <TableCell>
                    <StatusBadge status={d.status} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={d.document_type === "customer_refund" ? `-${d.total}` : d.total} currency={d.currency_code} />
                  </TableCell>
                  <TableCell className="hidden text-right sm:table-cell">
                    <Money value={d.document_type === "customer_payment" && d.status !== "void" ? d.balance_due : 0} currency={d.currency_code} blankZero />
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
