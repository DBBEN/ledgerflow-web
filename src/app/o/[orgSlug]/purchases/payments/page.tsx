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
import { listPurchaseDocuments } from "@/features/purchases/documents/queries";

export const metadata: Metadata = { title: "Payments made" };

export default async function VendorPaymentsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  const docs = await listPurchaseDocuments(context.organization.id, ["vendor_payment", "vendor_refund"]);
  const base = `/o/${orgSlug}/purchases/payments`;
  const currency = context.organization.base_currency;

  return (
    <>
      <PageHeader
        title="Payments made"
        description="Payments to vendors and refunds from them. Amounts not applied to bills stay as prepayments."
        actions={
          can(context, "purchases.documents.post") ? (
            <Button asChild>
              <Link href={`${base}/new`}>
                <PlusIcon />
                Record payment
              </Link>
            </Button>
          ) : null
        }
      />
      {docs.length === 0 ? (
        <EmptyState title="No payments yet" description="Record a payment when you pay a vendor's bill." />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-28">Date</TableHead>
                <TableHead className="w-32">Number</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead className="hidden md:table-cell">Paid through</TableHead>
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
                    {d.document_type === "vendor_refund" ? <span className="text-xs text-muted-foreground"> · refund</span> : null}
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{d.cash_account?.name}</TableCell>
                  <TableCell>
                    <StatusBadge status={d.status} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={d.document_type === "vendor_refund" ? `-${d.total}` : d.total} currency={currency} />
                  </TableCell>
                  <TableCell className="hidden text-right sm:table-cell">
                    <Money value={d.document_type === "vendor_payment" && d.status !== "void" ? d.balance_due : 0} currency={currency} blankZero />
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
