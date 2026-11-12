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
import { getSalesLookups } from "@/features/sales/lookups";
import { salesKind, segmentFor } from "@/features/sales/documents/kinds";
import { getSalesDocument } from "@/features/sales/documents/queries";
import { DocumentActions } from "@/features/sales/documents/components/document-actions";
import { AllocationList } from "@/features/sales/documents/components/allocation-list";
import { decimalForInput, percentForInput } from "@/features/sales/documents/form-defaults";
import { DocumentRecurringCard } from "@/features/recurring/components/document-recurring-card";
import { listAttachments } from "@/features/attachments/queries";
import { AttachmentsCard } from "@/features/attachments/components/attachments-card";
import { PaymentReportsCard } from "@/features/payment-methods/components/payment-reports-card";

export const metadata: Metadata = { title: "Document" };

const RELATION_LABELS: Record<string, string> = { converted_to: "Converted", credit_for: "Credit note for", copied_from: "Copied from" };

export default async function SalesDocumentPage({ params }: { params: Promise<{ orgSlug: string; kind: string; documentId: string }> }) {
  const { orgSlug, kind: segment, documentId } = await params;
  const kind = salesKind(segment);
  if (!kind) notFound();
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  const detail = await getSalesDocument(orgId, documentId);
  if (!detail || detail.doc.document_type !== kind.type) notFound();
  const { doc, lines, contact, allocations, relations, emails } = detail;

  const supabase = await createClient();
  const [entries, history, lookups, { data: profile }, attachments] = await Promise.all([
    getLedgerEntries(orgId, documentId),
    getDocumentHistory(orgId, documentId),
    getSalesLookups(orgId),
    supabase.from("tax_profiles").select("registered_name, registration_type").eq("id", doc.tax_profile_id ?? "").maybeSingle(),
    listAttachments(orgId, documentId),
  ]);
  const baseCurrency = context.organization.base_currency;
  const currency = doc.currency_code;
  const base = `/o/${orgSlug}/sales/${kind.segment}`;
  const isVat = profile?.registration_type === "vat_registered" && !doc.is_opening;
  const nonZero = (v: string | null) => v !== null && !toDecimal(v).isZero();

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
              <Link href={`/o/${orgSlug}/sales/customers/${contact.id}`} className="font-medium text-foreground hover:underline">
                {contact.display_name}
              </Link>
            ) : doc.document_type === "sales_receipt" ? (
              <span className="font-medium text-foreground">Walk-in customer</span>
            ) : null}
            <span>{doc.document_date}</span>
            {currency !== baseCurrency ? <span>· {currency} at {trimRate(doc.exchange_rate)}</span> : null}
            {doc.document_type === "sales_receipt" ? (
              <span>
                · received into {lookups.cashAccounts.find((a) => a.id === doc.cash_account_id)?.name ?? "—"}
                {doc.payment_method ? ` by ${doc.payment_method.toLowerCase()}` : ""}
              </span>
            ) : null}
            {doc.due_date ? <span>· {doc.document_type === "sales_order" ? "expected" : "due"} {doc.due_date}</span> : null}
            {doc.expiry_date ? <span>· valid until {doc.expiry_date}</span> : null}
            {doc.is_opening ? <span>· opening balance</span> : null}
            {doc.sent_at ? <span>· sent {new Date(doc.sent_at).toLocaleDateString("en-PH")}</span> : null}
          </span>
        }
        actions={
          <DocumentActions
            orgSlug={orgSlug}
            base={base}
            currency={currency}
            sellerName={profile?.registered_name ?? context.organization.name}
            cashAccounts={lookups.cashAccounts}
            permissions={{
              create: can(context, "sales.documents.create"),
              post: can(context, "sales.documents.post"),
              void: can(context, "sales.documents.void"),
              approve: can(context, "approvals.documents.approve") && doc.submitted_by !== context.userId,
            }}
            doc={{
              id: doc.id,
              type: doc.document_type,
              status: doc.status,
              number: doc.number,
              label: kind.label,
              contactId: doc.contact_id ?? "",
              contactName: contact?.display_name ?? "",
              contactEmail: contact?.email ?? null,
              total: doc.total,
              balance: doc.balance_due,
              documentDate: doc.document_date,
              dueDate: doc.due_date,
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
                  {isVat ? <TableHead className="hidden md:table-cell">VAT</TableHead> : null}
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
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{decimalForInput(l.quantity)}</TableCell>
                    <TableCell className="text-right">
                      <Money value={l.unit_price} currency={currency} />
                    </TableCell>
                    {isVat ? <TableCell className="hidden text-muted-foreground md:table-cell">{l.tax_codes?.description}</TableCell> : null}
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
              {doc.terms_text ? <p className="whitespace-pre-wrap text-muted-foreground">{doc.terms_text}</p> : null}
            </div>
            <dl className="space-y-1 rounded-lg border bg-muted/30 p-4 text-sm">
              {isVat ? (
                <>
                  <TotalRow label="VATable sales" value={doc.vatable_amount} currency={currency} />
                  {nonZero(doc.vat_exempt_amount) ? <TotalRow label="VAT-exempt sales" value={doc.vat_exempt_amount} currency={currency} /> : null}
                  {nonZero(doc.zero_rated_amount) ? <TotalRow label="Zero-rated sales" value={doc.zero_rated_amount} currency={currency} /> : null}
                  <TotalRow label="VAT" value={doc.tax_total} currency={currency} />
                </>
              ) : (
                <TotalRow label="Subtotal" value={doc.subtotal} currency={currency} />
              )}
              <div className="my-2 border-t" />
              <TotalRow label="Total" value={doc.total} currency={currency} strong />
              {currency !== baseCurrency ? (
                <TotalRow label={`Total in ${baseCurrency}`} value={toBase(doc.total, doc.exchange_rate).toFixed(2)} currency={baseCurrency} muted />
              ) : null}
              {doc.document_type === "invoice" && doc.status !== "draft" ? (
                <TotalRow label="Balance due" value={doc.balance_due} currency={currency} strong />
              ) : null}
              {doc.document_type === "credit_note" && doc.status !== "draft" ? (
                <TotalRow label="Credit remaining" value={doc.balance_due} currency={currency} strong />
              ) : null}
              {nonZero(doc.withholding_total) ? <TotalRow label="Expected withholding" value={doc.withholding_total} currency={currency} muted /> : null}
              {nonZero(doc.percentage_tax_total) ? <TotalRow label="Percentage tax accrued" value={doc.percentage_tax_total} currency={currency} muted /> : null}
            </dl>
          </div>

          {doc.document_type !== "quote" && doc.document_type !== "sales_order" && doc.document_type !== "sales_receipt" && doc.status !== "draft" ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{doc.document_type === "invoice" ? "Payments and credits" : "Applied and refunded"}</CardTitle>
              </CardHeader>
              <CardContent>
                <AllocationList orgSlug={orgSlug} documentId={doc.id} allocations={allocations} currency={currency} canRemove={can(context, "sales.documents.post")} />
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
          {doc.document_type === "invoice" ? (
            <PaymentReportsCard orgSlug={orgSlug} organizationId={orgId} documentId={doc.id} baseCurrency={baseCurrency} canReview={can(context, "sales.documents.post")} />
          ) : null}
          <AttachmentsCard orgSlug={orgSlug} organizationId={orgId} documentId={doc.id} attachments={attachments} canAttach={can(context, "attachments.files.manage")} />
          <DocumentRecurringCard
            orgSlug={orgSlug}
            doc={{ ...doc, contactName: contact?.display_name ?? null }}
            canCreate={can(context, "sales.documents.create")}
            canPost={can(context, "sales.documents.post")}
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
                        <Link className="font-mono text-xs hover:underline" href={`/o/${orgSlug}/sales/${segmentFor(other.document_type)}/${other.id}`}>
                          {other.number ?? "draft"}
                        </Link>
                      </li>
                    ) : null;
                  })}
                </ul>
              </CardContent>
            </Card>
          ) : null}
          {emails.length ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Emails</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2 text-sm">
                  {emails.map((e) => (
                    <li key={e.id}>
                      <div>{e.to_addresses.join(", ")}</div>
                      <div className="text-xs text-muted-foreground">
                        {new Date(e.created_at).toLocaleString("en-PH")} · {e.status === "logged" ? "not delivered (no provider)" : e.status}
                        {e.error ? ` · ${e.error}` : ""}
                      </div>
                    </li>
                  ))}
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
