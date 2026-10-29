import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { today } from "@/features/sales/tax-context";
import { getPurchaseLookups } from "@/features/purchases/lookups";
import { VendorPaymentForm } from "@/features/purchases/payments/components/vendor-payment-form";

export const metadata: Metadata = { title: "Record payment" };

export default async function NewVendorPaymentPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ vendor?: string; bill?: string }>;
}) {
  const [{ orgSlug }, { vendor, bill }] = await Promise.all([params, searchParams]);
  const context = await getOrgContext(orgSlug);
  if (!can(context, "purchases.documents.post")) notFound();
  const lookups = await getPurchaseLookups(context.organization.id);
  const defaultAccount = lookups.paidThroughAccounts.find((a) => a.system_key === "default_bank") ?? lookups.paidThroughAccounts[0];

  return (
    <>
      <PageHeader title="Record payment" />
      <Card>
        <CardContent>
          <VendorPaymentForm
            orgSlug={orgSlug}
            preselectBillId={bill}
            currency={context.organization.base_currency}
            lookups={lookups}
            defaultValues={{
              contactId: lookups.vendors.some((v) => v.id === vendor) ? vendor! : "",
              documentDate: today(),
              cashAccountId: defaultAccount?.id ?? "",
              amount: "",
              reference: "",
              paymentMethod: "",
              notes: "",
              exchangeRate: "",
              allocations: [],
            }}
          />
        </CardContent>
      </Card>
    </>
  );
}
