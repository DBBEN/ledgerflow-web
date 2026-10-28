import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { getSalesLookups } from "@/features/sales/lookups";
import { getContact } from "@/features/contacts/queries";
import { ContactForm } from "@/features/contacts/components/contact-form";
import type { ContactInput } from "@/features/contacts/schemas";

export const metadata: Metadata = { title: "Edit customer" };

export default async function EditCustomerPage({ params }: { params: Promise<{ orgSlug: string; contactId: string }> }) {
  const { orgSlug, contactId } = await params;
  const context = await getOrgContext(orgSlug);
  if (!can(context, "contacts.records.manage")) notFound();
  const [found, lookups] = await Promise.all([getContact(context.organization.id, contactId), getSalesLookups(context.organization.id)]);
  if (!found) notFound();
  const { contact: c, persons, addresses } = found;

  const defaults: ContactInput = {
    displayName: c.display_name,
    companyName: c.company_name ?? "",
    entityType: c.entity_type === "individual" ? "individual" : "corporation",
    isCustomer: c.is_customer,
    isVendor: c.is_vendor,
    tin: c.tin ?? "",
    tinBranchCode: c.tin_branch_code ?? "",
    vatStatus: (["vat_registered", "non_vat", "exempt"] as const).find((s) => s === c.vat_status) ?? "unknown",
    email: c.email ?? "",
    phone: c.phone ?? "",
    website: c.website ?? "",
    paymentTermsId: c.payment_terms_id ?? "",
    creditLimit: c.credit_limit ?? "",
    isWithholdingAgent: c.is_withholding_agent,
    defaultSalesWithholdingCodeId: c.default_sales_withholding_code_id ?? "",
    notes: c.notes ?? "",
    persons: persons.map((p) => ({ name: p.name, email: p.email ?? "", phone: p.phone ?? "", position: p.position ?? "", isPrimary: p.is_primary })),
    addresses: addresses.map((a) => ({
      kind: a.kind === "shipping" ? "shipping" : "billing",
      line1: a.line1,
      city: a.city,
      province: a.province,
      postalCode: a.postal_code,
      isDefault: a.is_default,
    })),
  };

  return (
    <>
      <PageHeader title={`Edit ${c.display_name}`} />
      <Card>
        <CardContent>
          <ContactForm
            orgSlug={orgSlug}
            contactId={c.id}
            defaultValues={defaults}
            paymentTerms={lookups.paymentTerms}
            withholdingCodes={lookups.withholdingCodes}
            withholdingEnabled={lookups.withholdingEnabled}
          />
        </CardContent>
      </Card>
    </>
  );
}
