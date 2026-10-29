import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { profileOn, today } from "@/features/sales/tax-context";
import { getPurchaseLookups } from "@/features/purchases/lookups";
import { purchaseKind, type PurchaseKindKey } from "@/features/purchases/kinds";
import { getPurchaseDocument } from "@/features/purchases/documents/queries";
import { linesFromDetail, purchaseLineDefaults } from "@/features/purchases/documents/form-defaults";
import type { PurchaseDocumentInput } from "@/features/purchases/documents/schemas";
import { PurchaseDocumentForm } from "@/features/purchases/documents/components/purchase-document-form";

export const metadata: Metadata = { title: "New" };

// ?vendor=<id> preselects the vendor; ?from=<bill id> starts a vendor credit from a bill.
export default async function NewPurchaseDocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; kind: string }>;
  searchParams: Promise<{ vendor?: string; from?: string }>;
}) {
  const [{ orgSlug, kind: segment }, { vendor: vendorId, from }] = await Promise.all([params, searchParams]);
  const kind = purchaseKind(segment);
  if (!kind) notFound();
  const context = await getOrgContext(orgSlug);
  if (!can(context, "purchases.documents.create")) notFound();
  const orgId = context.organization.id;
  const lookups = await getPurchaseLookups(orgId);
  const date = today();
  const isVat = profileOn(lookups.taxProfiles, date)?.isVat ?? false;
  const source = kind.type === "vendor_credit" && from ? await getPurchaseDocument(orgId, from) : null;
  const vendor = lookups.vendors.find((v) => v.id === (source?.doc.contact_id ?? vendorId));

  const defaults: PurchaseDocumentInput = {
    documentType: kind.type,
    contactId: vendor?.id ?? "",
    documentDate: date,
    dueDate: "",
    paymentTermsId: kind.type === "bill" ? (vendor?.payment_terms_id ?? "") : "",
    reference: "",
    notes: source ? `Credit for ${source.doc.number}` : "",
    pricesIncludeTax: source?.doc.prices_include_tax ?? (isVat && lookups.pricesIncludeTaxDefault),
    isOpening: false,
    cashAccountId: kind.type === "expense" ? (lookups.paidThroughAccounts.find((a) => a.account_subtype === "bank")?.id ?? "") : "",
    paymentMethod: "",
    exchangeRate: "",
    creditForBillId: source?.doc.document_type === "bill" ? source.doc.id : "",
    lines: source ? linesFromDetail(source.lines, false) : [purchaseLineDefaults(kind.type, lookups, isVat, vendor)],
  };

  return (
    <>
      <PageHeader title={kind.type === "expense" ? "Record expense" : `New ${kind.label.toLowerCase()}`} />
      <Card>
        <CardContent>
          <PurchaseDocumentForm
            orgSlug={orgSlug}
            kindKey={kind.segment as PurchaseKindKey}
            defaultValues={defaults}
            lookups={lookups}
            canPost={can(context, "purchases.documents.post")}
            currency={context.organization.base_currency}
          />
        </CardContent>
      </Card>
    </>
  );
}
