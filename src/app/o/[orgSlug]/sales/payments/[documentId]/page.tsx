import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmVoidButton } from "@/features/sales/documents/components/confirm-void-button";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { can, getOrgContext } from "@/lib/org-context";
import { trimRate } from "@/features/currencies/rates";
import { toDecimal } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { getDocumentHistory } from "@/features/audit/queries";
import { HistoryTimeline } from "@/features/audit/components/history-timeline";
import { getLedgerEntries } from "@/features/accountant/journals/queries";
import { LedgerEntries } from "@/features/accountant/journals/components/ledger-entries";
import { getSalesLookups } from "@/features/sales/lookups";
import { getSalesDocument } from "@/features/sales/documents/queries";
import { AllocationList } from "@/features/sales/documents/components/allocation-list";
import { ApplyCreditDialog } from "@/features/sales/documents/components/apply-credit-dialog";
import { listAttachments } from "@/features/attachments/queries";
import { AttachmentsCard } from "@/features/attachments/components/attachments-card";
import { RefundDialog } from "@/features/sales/documents/components/refund-dialog";

export const metadata: Metadata = { title: "Payment" };

export default async function PaymentPage({ params }: { params: Promise<{ orgSlug: string; documentId: string }> }) {
  const { orgSlug, documentId } = await params;
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  const detail = await getSalesDocument(orgId, documentId);
  if (!detail || !["customer_payment", "customer_refund"].includes(detail.doc.document_type)) notFound();
  const { doc, contact, allocations } = detail;
  const supabase = await createClient();
  const [entries, history, lookups, { data: account }, attachments] = await Promise.all([
    getLedgerEntries(orgId, documentId),
    getDocumentHistory(orgId, documentId),
    getSalesLookups(orgId),
    supabase.from("accounts").select("code, name").eq("id", doc.cash_account_id ?? "").maybeSingle(),
    listAttachments(orgId, documentId),
  ]);
  const baseCurrency = context.organization.base_currency;
  const currency = doc.currency_code;
  const isPayment = doc.document_type === "customer_payment";
  const posted = doc.status === "posted";
  const canPost = can(context, "sales.documents.post");
  const unapplied = isPayment && posted ? doc.balance_due : "0";
  const hasCredit = toDecimal(unapplied).gt(0);

  return (
    <>
      <Link href={`/o/${orgSlug}/sales/payments`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeftIcon className="size-4" />
        Payments received
      </Link>
      <PageHeader
        title={`${isPayment ? "Payment" : "Refund"} ${doc.number}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={doc.status} />
            {contact ? (
              <Link href={`/o/${orgSlug}/sales/customers/${contact.id}`} className="font-medium text-foreground hover:underline">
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
                  <Link href={`/o/${orgSlug}/sales/payments/${doc.id}/edit`}>Edit</Link>
                </Button>
              ) : null}
              {hasCredit ? (
                <>
                  <ApplyCreditDialog orgSlug={orgSlug} sourceId={doc.id} contactId={doc.contact_id ?? ""} available={unapplied} minDate={doc.document_date} currency={currency} />
                  <RefundDialog orgSlug={orgSlug} sourceId={doc.id} available={unapplied} minDate={doc.document_date} currency={currency} cashAccounts={lookups.cashAccounts} />
                </>
              ) : null}
              {can(context, "sales.documents.void") ? <ConfirmVoidButton orgSlug={orgSlug} documentId={doc.id} label={isPayment ? "payment" : "refund"} /> : null}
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
                  <dt className="text-muted-foreground">{isPayment ? "Amount received" : "Amount refunded"}</dt>
                  <dd className="text-lg font-semibold">
                    <Money value={doc.total} currency={currency} />
                  </dd>
                </div>
                {isPayment && !toDecimal(doc.withholding_total).isZero() ? (
                  <div>
                    <dt className="text-muted-foreground">Tax withheld (2307)</dt>
                    <dd className="text-lg font-semibold">
                      <Money value={doc.withholding_total} currency={currency} />
                    </dd>
                  </div>
                ) : null}
                {isPayment ? (
                  <div>
                    <dt className="text-muted-foreground">Unapplied credit</dt>
                    <dd className="text-lg font-semibold">
                      <Money value={unapplied} currency={currency} />
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt className="text-muted-foreground">{isPayment ? "Deposited to" : "Paid from"}</dt>
                  <dd>{account ? `${account.code} · ${account.name}` : "—"}</dd>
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
          <AttachmentsCard orgSlug={orgSlug} organizationId={orgId} documentId={doc.id} attachments={attachments} canAttach={can(context, "attachments.files.manage")} />
          <Card>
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
