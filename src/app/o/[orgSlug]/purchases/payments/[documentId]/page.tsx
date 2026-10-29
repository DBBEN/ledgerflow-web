import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { can, getOrgContext } from "@/lib/org-context";
import { trimRate } from "@/features/currencies/rates";
import { toDecimal } from "@/lib/money";
import { getDocumentHistory } from "@/features/audit/queries";
import { HistoryTimeline } from "@/features/audit/components/history-timeline";
import { getLedgerEntries } from "@/features/accountant/journals/queries";
import { LedgerEntries } from "@/features/accountant/journals/components/ledger-entries";
import { AllocationList } from "@/features/sales/documents/components/allocation-list";
import { ApplyCreditDialog } from "@/features/sales/documents/components/apply-credit-dialog";
import { RefundDialog } from "@/features/sales/documents/components/refund-dialog";
import { ConfirmVoidButton } from "@/features/sales/documents/components/confirm-void-button";
import { listAttachments } from "@/features/attachments/queries";
import { AttachmentsCard } from "@/features/attachments/components/attachments-card";
import { getPurchaseLookups } from "@/features/purchases/lookups";
import { getPurchaseDocument } from "@/features/purchases/documents/queries";

export const metadata: Metadata = { title: "Payment" };

export default async function VendorPaymentPage({ params }: { params: Promise<{ orgSlug: string; documentId: string }> }) {
  const { orgSlug, documentId } = await params;
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  const detail = await getPurchaseDocument(orgId, documentId);
  if (!detail || !["vendor_payment", "vendor_refund"].includes(detail.doc.document_type)) notFound();
  const { doc, contact, allocations } = detail;
  const [entries, history, lookups, attachments] = await Promise.all([
    getLedgerEntries(orgId, documentId),
    getDocumentHistory(orgId, documentId),
    getPurchaseLookups(orgId),
    listAttachments(orgId, documentId),
  ]);
  const baseCurrency = context.organization.base_currency;
  const currency = doc.currency_code;
  const isPayment = doc.document_type === "vendor_payment";
  const posted = doc.status === "posted";
  const canPost = can(context, "purchases.documents.post");
  const unapplied = isPayment && posted ? doc.balance_due : "0";
  const hasCredit = toDecimal(unapplied).gt(0);

  return (
    <>
      <Link href={`/o/${orgSlug}/purchases/payments`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeftIcon className="size-4" />
        Payments made
      </Link>
      <PageHeader
        title={`${isPayment ? "Payment" : "Refund"} ${doc.number}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={doc.status} />
            {contact ? (
              <Link href={`/o/${orgSlug}/purchases/vendors/${contact.id}`} className="font-medium text-foreground hover:underline">
                {contact.display_name}
              </Link>
            ) : null}
            <span>{doc.document_date}</span>
            {currency !== baseCurrency ? <span>· {currency} at {trimRate(doc.exchange_rate)}</span> : null}
          </span>
        }
        actions={
          posted && canPost ? (
            <>
              {isPayment ? (
                <Button variant="outline" asChild>
                  <Link href={`/o/${orgSlug}/purchases/payments/${doc.id}/edit`}>Edit</Link>
                </Button>
              ) : null}
              {hasCredit ? (
                <>
                  <ApplyCreditDialog orgSlug={orgSlug} sourceId={doc.id} contactId={doc.contact_id ?? ""} available={unapplied} minDate={doc.document_date} currency={currency} side="purchases" />
                  <RefundDialog orgSlug={orgSlug} sourceId={doc.id} available={unapplied} minDate={doc.document_date} currency={currency} cashAccounts={lookups.cashAccounts} side="purchases" />
                </>
              ) : null}
              {can(context, "purchases.documents.void") ? <ConfirmVoidButton orgSlug={orgSlug} documentId={doc.id} label={isPayment ? "payment" : "refund"} /> : null}
            </>
          ) : null
        }
      />
      {doc.status === "void" && doc.void_reason ? <p className="mb-4 text-sm text-muted-foreground">Void reason: {doc.void_reason}</p> : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardContent>
              <dl className="grid gap-4 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-muted-foreground">{isPayment ? "Amount paid" : "Amount refunded to us"}</dt>
                  <dd className="text-lg font-semibold">
                    <Money value={doc.total} currency={currency} />
                  </dd>
                </div>
                {isPayment && !toDecimal(doc.withholding_total).isZero() ? (
                  <div>
                    <dt className="text-muted-foreground">EWT withheld (2307)</dt>
                    <dd className="text-lg font-semibold">
                      <Money value={doc.withholding_total} currency={currency} />
                    </dd>
                  </div>
                ) : null}
                {isPayment ? (
                  <div>
                    <dt className="text-muted-foreground">Unapplied prepayment</dt>
                    <dd className="text-lg font-semibold">
                      <Money value={unapplied} currency={currency} />
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt className="text-muted-foreground">{isPayment ? "Paid through" : "Received into"}</dt>
                  <dd>{doc.cash_account ? `${doc.cash_account.code} · ${doc.cash_account.name}` : "—"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Method</dt>
                  <dd>{doc.payment_method ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Reference</dt>
                  <dd>{doc.reference ?? "—"}</dd>
                </div>
              </dl>
              {doc.notes ? <p className="mt-4 text-sm whitespace-pre-wrap">{doc.notes}</p> : null}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{isPayment ? "Applied to" : "Refund of"}</CardTitle>
            </CardHeader>
            <CardContent>
              <AllocationList orgSlug={orgSlug} documentId={doc.id} allocations={allocations} currency={currency} canRemove={canPost} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Ledger entries</CardTitle>
            </CardHeader>
            <CardContent>
              <LedgerEntries entries={entries} currency={baseCurrency} />
            </CardContent>
          </Card>
        </div>
        <div className="space-y-6">
          <AttachmentsCard orgSlug={orgSlug} organizationId={orgId} documentId={doc.id} attachments={attachments} canAttach={can(context, "purchases.documents.create")} />
          <Card className="h-fit">
            <CardHeader>
              <CardTitle className="text-base">History</CardTitle>
            </CardHeader>
            <CardContent>
              <HistoryTimeline events={history} />
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
