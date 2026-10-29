import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { getPurchaseLookups } from "@/features/purchases/lookups";
import { emptyContact } from "@/features/contacts/schemas";
import { ContactForm } from "@/features/contacts/components/contact-form";

export const metadata: Metadata = { title: "New vendor" };

export default async function NewVendorPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  if (!can(context, "contacts.records.manage")) notFound();
  const lookups = await getPurchaseLookups(context.organization.id);
  return (
    <>
      <PageHeader title="New vendor" />
      <Card>
        <CardContent>
          <ContactForm
            orgSlug={orgSlug}
            role="vendor"
            defaultValues={emptyContact("vendor")}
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
