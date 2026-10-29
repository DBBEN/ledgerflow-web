import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { can, getOrgContext } from "@/lib/org-context";
import { ApprovalBanner } from "@/features/approvals/components/approval-banner";
import { trimRate } from "@/features/currencies/rates";
import { toBase, toDecimal } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { getDocumentHistory } from "@/features/audit/queries";
import { HistoryTimeline } from "@/features/audit/components/history-timeline";
import { getLedgerEntries } from "@/features/accountant/journals/queries";
import { LedgerEntries } from "@/features/accountant/journals/components/ledger-entries";
import { AllocationList } from "@/features/sales/documents/components/allocation-list";
import { decimalForInput, percentForInput } from "@/features/sales/documents/form-defaults";
import { documentHref } from "@/features/documents/paths";
import { listAttachments } from "@/features/attachments/queries";
import { AttachmentsCard } from "@/features/attachments/components/attachments-card";
import { getPurchaseLookups } from "@/features/purchases/lookups";
import { purchaseKind } from "@/features/purchases/kinds";
import { getPurchaseDocument } from "@/features/purchases/documents/queries";
import { PurchaseDocumentActions } from "@/features/purchases/documents/components/purchase-document-actions";
import { DocumentRecurringCard } from "@/features/recurring/components/document-recurring-card";

export const metadata: Metadata = { title: "Document" };

const RELATION_LABELS: Record<string, string> = { converted_to: "Converted", credit_for: "Vendor credit for", copied_from: "Copied from" };

export default async function PurchaseDocumentPage({ params }: { params: Promise<{ orgSlug: string; kind: string; documentId: string }> }) {
  const { orgSlug, kind: segment, documentId } = await params;
  const kind = purchaseKind(segment);
  if (!kind) notFound();
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  const detail = await getPurchaseDocument(orgId, documentId);
  if (!detail || detail.doc.document_type !== kind.type) notFound();
  const { doc, lines, contact, allocations, relations } = detail;

  const supabase = await createClient();
  const [entries, history, lookups, attachments, { data: profile }] = await Promise.all([
    getLedgerEntries(orgId, documentId),
    getDocumentHistory(orgId, documentId),
    getPurchaseLookups(orgId),
    listAttachments(orgId, documentId),
    supabase.from("tax_profiles").select("registration_type").eq("id", doc.tax_profile_id ?? "").maybeSingle(),
  ]);
  const baseCurrency = context.organization.base_currency;
  const currency = doc.currency_code;
  const base = `/o/${orgSlug}/purchases/${kind.segment}`;
  const isVat = profile?.registration_type === "vat_registered" && !doc.is_opening;
  const nonZero = (v: string | null) => v !== null && !toDecimal(v).isZero();
  const ewtPosted = nonZero(doc.withholding_total) && (doc.document_type === "expense" || (doc.document_type === "bill" && !doc.withholding_on_payment));
  const showVatColumn = isVat && lines.some((l) => l.vat_treatment !== "non_vat_supplier");

  return (
    <>
      <Link href={base} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeftIcon className="size-4" />
        {kind.plural}
      </Link>
      <PageHeader
        title={doc.number ?? `Draft ${kind.label.toLowerCase()}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={doc.status} documentType={doc.document_type} dueDate={doc.due_date} />
            {contact ? (
              <Link href={`/o/${orgSlug}/purchases/vendors/${contact.id}`} className="font-medium text-foreground hover:underline">
                {contact.display_name}
              </Link>
            ) : null}
            <span>{doc.document_date}</span>
            {currency !== baseCurrency ? <span>· {currency} at {trimRate(doc.exchange_rate)}</span> : null}
            {doc.due_date ? <span>· {doc.document_type === "purchase_order" ? "deliver by" : "due"} {doc.due_date}</span> : null}
            {doc.reference ? <span>· ref {doc.reference}</span> : null}
            {doc.cash_account ? <span>· paid through {doc.cash_account.name}</span> : null}
            {doc.is_opening ? <span>· opening balance</span> : null}
          </span>
        }
        actions={
          <PurchaseDocumentActions
            orgSlug={orgSlug}
            base={base}
            currency={currency}
            cashAccounts={lookups.cashAccounts}
            permissions={{
              create: can(context, "purchases.documents.create"),
              post: can(context, "purchases.documents.post"),
              void: can(context, "purchases.documents.void"),
              approve: can(context, "approvals.documents.approve") && doc.submitted_by !== context.userId,
            }}
            doc={{
              id: doc.id,
              type: doc.document_type,
              status: doc.status,
              number: doc.number,
              label: kind.label,
              contactId: doc.contact_id ?? "",
              balance: doc.balance_due,
              documentDate: doc.document_date,
            }}
          />
        }
      />
      {doc.status === "void" && doc.void_reason ? <p className="mb-4 text-sm text-muted-foreground">Void reason: {doc.void_reason}</p> : null}
      <ApprovalBanner doc={doc} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Rate</TableHead>
                  {showVatColumn ? <TableHead className="hidden md:table-cell">VAT</TableHead> : null}
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l) => (
                  <TableRow key={l.line_no}>
                    <TableCell className="whitespace-pre-wrap">
                      <div>{l.description ?? l.items?.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {l.accounts ? `${l.accounts.code} · ${l.accounts.name}` : null}
                        {l.discount_rate && !toDecimal(l.discount_rate).isZero() ? ` · ${percentForInput(l.discount_rate)}% off` : null}
                        {l.withholding ? ` · EWT ${l.withholding.code}` : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{decimalForInput(l.quantity)}</TableCell>
                    <TableCell className="text-right">
                      <Money value={l.unit_price} currency={currency} />
                    </TableCell>
                    {showVatColumn ? <TableCell className="hidden text-muted-foreground md:table-cell">{l.tax_codes?.description}</TableCell> : null}
                    <TableCell className="text-right">
                      <Money value={l.line_amount} currency={currency} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-3 text-sm">
              {doc.notes ? <p className="whitespace-pre-wrap">{doc.notes}</p> : null}
              {isVat && !showVatColumn ? <p className="text-muted-foreground">Purchased from a non-VAT supplier: no input VAT claimed.</p> : null}
            </div>
            <dl className="space-y-1 rounded-lg border bg-muted/30 p-4 text-sm">
              <TotalRow label={isVat ? "Purchases (net of VAT)" : "Subtotal"} value={doc.subtotal} currency={currency} />
              {isVat && nonZero(doc.tax_total) ? <TotalRow label="Input VAT" value={doc.tax_total} currency={currency} /> : null}
              <div className="my-2 border-t" />
              <TotalRow label="Total" value={doc.total} currency={currency} strong />
              {currency !== baseCurrency ? (
                <TotalRow label={`Total in ${baseCurrency}`} value={toBase(doc.total, doc.exchange_rate).toFixed(2)} currency={baseCurrency} muted />
              ) : null}
              {ewtPosted ? <TotalRow label="EWT withheld" value={doc.withholding_total} currency={currency} muted /> : null}
              {doc.document_type === "bill" && doc.withholding_on_payment && nonZero(doc.withholding_total) ? (
                <TotalRow label="EWT to withhold on payment" value={doc.withholding_total} currency={currency} muted />
              ) : null}
              {doc.document_type === "expense" && ewtPosted ? (
                <TotalRow label="Paid" value={toDecimal(doc.total).minus(toDecimal(doc.withholding_total)).toFixed(2)} currency={currency} strong />
              ) : null}
              {doc.document_type === "bill" && doc.status !== "draft" && doc.status !== "void" ? (
                <TotalRow label="Balance due" value={doc.balance_due} currency={currency} strong />
              ) : null}
              {doc.document_type === "vendor_credit" && doc.status !== "draft" && doc.status !== "void" ? (
                <TotalRow label="Credit remaining" value={doc.balance_due} currency={currency} strong />
              ) : null}
            </dl>
          </div>

          {(doc.document_type === "bill" || doc.document_type === "vendor_credit") && doc.status !== "draft" ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{doc.document_type === "bill" ? "Payments and credits" : "Applied and refunded"}</CardTitle>
              </CardHeader>
              <CardContent>
                <AllocationList orgSlug={orgSlug} documentId={doc.id} allocations={allocations} currency={currency} canRemove={can(context, "purchases.documents.post")} />
              </CardContent>
            </Card>
          ) : null}

          {entries.length ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Ledger entries</CardTitle>
              </CardHeader>
              <CardContent>
                <LedgerEntries entries={entries} currency={baseCurrency} />
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-6">
          <DocumentRecurringCard
            orgSlug={orgSlug}
            doc={{ ...doc, contactName: contact?.display_name ?? null }}
            canCreate={can(context, "purchases.documents.create")}
            canPost={can(context, "purchases.documents.post")}
          />
          <AttachmentsCard
            orgSlug={orgSlug}
            organizationId={orgId}
            documentId={doc.id}
            attachments={attachments}
            canAttach={can(context, "purchases.documents.create")}
          />
          {relations.length ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Related</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-1 text-sm">
                  {relations.map((r, i) => {
                    const other = r.from?.id === doc.id ? r.to : r.from;
                    return other ? (
                      <li key={i}>
                        {RELATION_LABELS[r.relation] ?? r.relation}:{" "}
                        <Link className="font-mono text-xs hover:underline" href={documentHref(orgSlug, other.document_type, other.id)}>
                          {other.number ?? "draft"}
                        </Link>
                      </li>
                    ) : null;
                  })}
                </ul>
              </CardContent>
            </Card>
          ) : null}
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

function TotalRow({ label, value, currency, strong, muted }: { label: string; value: string; currency: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? "font-semibold" : ""} ${muted ? "text-muted-foreground" : ""}`}>
      <dt>{label}</dt>
      <dd>
        <Money value={value} currency={currency} />
      </dd>
    </div>
  );
}
