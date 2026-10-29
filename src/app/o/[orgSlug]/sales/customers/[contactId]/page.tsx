import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { can, getOrgContext } from "@/lib/org-context";
import { PortalLinkCard } from "@/features/portal/components/portal-link-card";
import { sum, toDecimal } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { getContact } from "@/features/contacts/queries";
import { VAT_STATUS_LABELS } from "@/features/contacts/schemas";
import { ContactActiveButton } from "@/features/contacts/components/contact-active-button";
import { formatAddress } from "@/features/organizations/schemas";
import { segmentFor } from "@/features/sales/documents/kinds";
import { listSalesDocuments } from "@/features/sales/documents/queries";

export const metadata: Metadata = { title: "Customer" };

const TYPE_LABELS: Record<string, string> = {
  invoice: "Invoice", credit_note: "Credit note", customer_payment: "Payment", customer_refund: "Refund", quote: "Quote",
};

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; contactId: string }>;
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const [{ orgSlug, contactId }, sp] = await Promise.all([params, searchParams]);
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  const found = await getContact(orgId, contactId);
  if (!found) notFound();
  const { contact, persons, addresses } = found;
  const currency = context.organization.base_currency;
  const today = new Date().toISOString().slice(0, 10);
  const from = sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : `${today.slice(0, 4)}-01-01`;
  const to = sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? sp.to : today;

  const supabase = await createClient();
  const [{ data: open }, { data: statement }, documents, { data: portalLink }] = await Promise.all([
    supabase.rpc("ar_aging", { p_organization_id: orgId }).select("document_id, document_type, number, document_date, due_date, balance::text, bucket").eq("contact_id", contactId),
    supabase.rpc("customer_statement", { p_organization_id: orgId, p_contact_id: contactId, p_from: from, p_to: to }).select("entry_date, document_id, document_type, number, description, debit::text, credit::text, is_opening"),
    listSalesDocuments(orgId, ["quote", "invoice", "credit_note", "customer_payment", "customer_refund"], { contactId, limit: 20 }),
    supabase.from("customer_portal_links").select("created_at, last_viewed_at").eq("contact_id", contactId).is("revoked_at", null).maybeSingle(),
  ]);

  const receivable = sum((open ?? []).filter((o) => toDecimal(o.balance).gt(0)).map((o) => o.balance));
  const credits = sum((open ?? []).filter((o) => toDecimal(o.balance).lt(0)).map((o) => o.balance)).neg();
  const statementRows: (NonNullable<typeof statement>[number] & { balance: ReturnType<typeof toDecimal> })[] = [];
  for (const r of statement ?? []) {
    const previous = statementRows.at(-1)?.balance ?? toDecimal(0);
    statementRows.push({ ...r, balance: previous.plus(toDecimal(r.debit)).minus(toDecimal(r.credit)) });
  }
  const running = statementRows.at(-1)?.balance ?? toDecimal(0);
  const base = `/o/${orgSlug}/sales`;

  return (
    <>
      <Link href={`${base}/customers`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeftIcon className="size-4" />
        Customers
      </Link>
      <PageHeader
        title={contact.display_name}
        description={
          <span className="flex flex-wrap gap-2">
            {contact.company_name ? <span>{contact.company_name}</span> : null}
            {!contact.is_active ? <Badge variant="outline">Archived</Badge> : null}
            {contact.is_withholding_agent ? <Badge variant="secondary">Withholding agent</Badge> : null}
          </span>
        }
        actions={
          <>
            {can(context, "sales.documents.create") && contact.is_active ? (
              <Button asChild>
                <Link href={`${base}/invoices/new?customer=${contact.id}`}>New invoice</Link>
              </Button>
            ) : null}
            {can(context, "sales.documents.post") && contact.is_active ? (
              <Button variant="outline" asChild>
                <Link href={`${base}/payments/new?customer=${contact.id}`}>Record payment</Link>
              </Button>
            ) : null}
            {can(context, "contacts.records.manage") ? (
              <>
                <Button variant="outline" asChild>
                  <Link href={`${base}/customers/${contact.id}/edit`}>Edit</Link>
                </Button>
                <ContactActiveButton orgSlug={orgSlug} contactId={contact.id} active={contact.is_active} />
              </>
            ) : null}
          </>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-normal text-muted-foreground">Receivable</CardTitle>
            <div className="text-2xl font-semibold">
              <Money value={receivable} currency={currency} />
            </div>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-normal text-muted-foreground">Unused credits</CardTitle>
            <div className="text-2xl font-semibold">
              <Money value={credits} currency={currency} />
            </div>
          </CardHeader>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Statement</CardTitle>
              <form className="flex flex-wrap items-end gap-2 text-sm">
                <Input type="date" name="from" defaultValue={from} aria-label="From" className="w-40" />
                <Input type="date" name="to" defaultValue={to} aria-label="To" className="w-40" />
                <Button type="submit" variant="outline" size="sm">
                  Update
                </Button>
              </form>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Transaction</TableHead>
                    <TableHead className="text-right">Charges</TableHead>
                    <TableHead className="text-right">Payments / credits</TableHead>
                    <TableHead className="text-right">Balance</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {statementRows.map((r, i) => (
                    <TableRow key={i}>
                      <TableCell>{r.entry_date}</TableCell>
                      <TableCell>
                        {r.is_opening ? (
                          r.description
                        ) : (
                          <>
                            {TYPE_LABELS[r.document_type ?? ""] ?? ""}{" "}
                            {r.document_id ? (
                              <Link className="font-mono text-xs hover:underline" href={`${base}/${segmentFor(r.document_type!)}/${r.document_id}`}>
                                {r.number}
                              </Link>
                            ) : null}
                            {r.description && r.description !== r.number ? <span className="text-muted-foreground"> · {r.description}</span> : null}
                          </>
                        )}
                      </TableCell>
                      <TableCell className="text-right">{r.is_opening ? null : <Money value={r.debit} currency={currency} blankZero />}</TableCell>
                      <TableCell className="text-right">{r.is_opening ? null : <Money value={r.credit} currency={currency} blankZero />}</TableCell>
                      <TableCell className="text-right">
                        <Money value={r.balance} currency={currency} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell colSpan={4}>Balance as of {to}</TableCell>
                    <TableCell className="text-right">
                      <Money value={running} currency={currency} />
                    </TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Recent documents</CardTitle>
            </CardHeader>
            <CardContent>
              {documents.length === 0 ? (
                <p className="text-sm text-muted-foreground">No documents yet.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {documents.map((d) => (
                    <li key={d.id} className="flex flex-wrap items-center gap-3 py-2">
                      <span className="w-24 text-muted-foreground">{d.document_date}</span>
                      <span className="w-24">{TYPE_LABELS[d.document_type]}</span>
                      <Link className="font-mono text-xs hover:underline" href={`${base}/${segmentFor(d.document_type)}/${d.id}`}>
                        {d.number ?? "Draft"}
                      </Link>
                      <StatusBadge status={d.status} documentType={d.document_type} dueDate={d.due_date} />
                      <span className="ml-auto">
                        <Money value={d.total} currency={d.currency_code} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="h-fit space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Details</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="space-y-3 text-sm">
              <Detail label="TIN" value={contact.tin ? `${contact.tin}${contact.tin_branch_code ? `-${contact.tin_branch_code}` : ""}` : null} />
              <Detail label="VAT status" value={VAT_STATUS_LABELS[contact.vat_status as keyof typeof VAT_STATUS_LABELS]} />
              <Detail label="Type" value={contact.entity_type === "individual" ? "Individual" : "Business / corporation"} />
              <Detail label="Email" value={contact.email} />
              <Detail label="Phone" value={contact.phone} />
              {addresses.map((a) => (
                <Detail key={a.id} label={`${a.kind === "billing" ? "Billing" : "Shipping"} address`} value={formatAddress({ ...a })} />
              ))}
              {persons.map((p) => (
                <Detail key={p.id} label={p.position || "Contact person"} value={[p.name, p.email, p.phone].filter(Boolean).join(" · ")} />
              ))}
              <Detail label="Notes" value={contact.notes} />
            </dl>
          </CardContent>
        </Card>
        <PortalLinkCard orgSlug={orgSlug} contactId={contact.id} active={portalLink ?? null} canManage={can(context, "sales.documents.post")} />
        </div>
      </div>
    </>
  );
}

function Detail({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="whitespace-pre-wrap">{value}</dd>
    </div>
  );
}
