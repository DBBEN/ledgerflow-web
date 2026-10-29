import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { getSalesLookups } from "@/features/sales/lookups";
import { profileOn, today } from "@/features/sales/tax-context";
import { salesKind, type SalesKindKey } from "@/features/sales/documents/kinds";
import { getSalesDocument } from "@/features/sales/documents/queries";
import { emptySalesLine, type SalesDocumentInput } from "@/features/sales/documents/schemas";
import { SalesDocumentForm } from "@/features/sales/documents/components/sales-document-form";
import { decimalForInput, lineDefaults, percentForInput } from "@/features/sales/documents/form-defaults";

export const metadata: Metadata = { title: "New" };

// ?customer=<id> preselects the customer; ?from=<invoice id> starts a credit note from an invoice.
export default async function NewSalesDocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; kind: string }>;
  searchParams: Promise<{ customer?: string; from?: string }>;
}) {
  const [{ orgSlug, kind: segment }, { customer, from }] = await Promise.all([params, searchParams]);
  const kind = salesKind(segment);
  if (!kind) notFound();
  const context = await getOrgContext(orgSlug);
  if (!can(context, "sales.documents.create")) notFound();
  const orgId = context.organization.id;
  const lookups = await getSalesLookups(orgId);
  const date = today();
  const isVat = profileOn(lookups.taxProfiles, date)?.isVat ?? false;
  const contact = lookups.customers.find((c) => c.id === customer);
  const source = kind.type === "credit_note" && from ? await getSalesDocument(orgId, from) : null;

  const defaults: SalesDocumentInput = {
    contactId: source?.doc.contact_id ?? contact?.id ?? "",
    documentDate: date,
    dueDate: "",
    expiryDate: "",
    paymentTermsId: contact?.payment_terms_id ?? lookups.paymentTerms.find((t) => t.is_default)?.id ?? "",
    reference: source?.doc.number ?? "",
    notes: "",
    termsText: "",
    pricesIncludeTax: source?.doc.prices_include_tax ?? (isVat && lookups.pricesIncludeTaxDefault),
    isOpening: false,
    creditForInvoiceId: source?.doc.document_type === "invoice" ? source.doc.id : "",
    cashAccountId: kind.type === "sales_receipt" ? (lookups.cashAccounts.find((a) => a.system_key === "cash_on_hand") ?? lookups.cashAccounts[0])?.id ?? "" : "",
    paymentMethod: kind.type === "sales_receipt" ? "Cash" : "",
    exchangeRate: "",
    lines: source
      ? source.lines.map((l) => ({
          itemId: l.item_id ?? "",
          description: l.description ?? "",
          quantity: decimalForInput(l.quantity ?? "1"),
          unitPrice: decimalForInput(l.unit_price ?? "0"),
          discountPercent: percentForInput(l.discount_rate),
          accountId: lookups.salesReturnsAccountId ?? l.account_id ?? "",
          taxCodeId: l.tax_code_id ?? "",
          withholdingCodeId: "",
        }))
      : [{ ...emptySalesLine(), ...lineDefaults(kind.type, lookups, isVat, contact) }],
  };

  return (
    <>
      <PageHeader title={`New ${kind.label.toLowerCase()}`} />
      <Card>
        <CardContent>
          <SalesDocumentForm
            orgSlug={orgSlug}
            kindKey={kind.segment as SalesKindKey}
            defaultValues={defaults}
            lookups={lookups}
            canPost={can(context, "sales.documents.post")}
            currency={context.organization.base_currency}
          />
        </CardContent>
      </Card>
    </>
  );
}
