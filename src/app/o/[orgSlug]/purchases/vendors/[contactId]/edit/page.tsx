import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { getPurchaseLookups } from "@/features/purchases/lookups";
import { getContact } from "@/features/contacts/queries";
import { toContactFormValues } from "@/features/contacts/form-values";
import { ContactForm } from "@/features/contacts/components/contact-form";

export const metadata: Metadata = { title: "Edit vendor" };

export default async function EditVendorPage({ params }: { params: Promise<{ orgSlug: string; contactId: string }> }) {
  const { orgSlug, contactId } = await params;
  const context = await getOrgContext(orgSlug);
  if (!can(context, "contacts.records.manage")) notFound();
  const [found, lookups] = await Promise.all([getContact(context.organization.id, contactId), getPurchaseLookups(context.organization.id)]);
  if (!found) notFound();

  return (
    <>
      <PageHeader title={`Edit ${found.contact.display_name}`} />
      <Card>
        <CardContent>
          <ContactForm
            orgSlug={orgSlug}
            role="vendor"
            contactId={found.contact.id}
            defaultValues={toContactFormValues(found)}
            paymentTerms={lookups.paymentTerms}
            withholdingCodes={lookups.withholdingCodes}
            withholdingEnabled={lookups.withholdingEnabled}
            currencies={lookups.currencies}
            baseCurrency={lookups.baseCurrency}
          />
        </CardContent>
      </Card>
    </>
  );
}
