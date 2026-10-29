import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { getSalesLookups } from "@/features/sales/lookups";
import { today } from "@/features/sales/tax-context";
import { PaymentForm } from "@/features/sales/payments/components/payment-form";

export const metadata: Metadata = { title: "Record payment" };

export default async function NewPaymentPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ customer?: string; invoice?: string }>;
}) {
  const [{ orgSlug }, { customer, invoice }] = await Promise.all([params, searchParams]);
  const context = await getOrgContext(orgSlug);
  if (!can(context, "sales.documents.post")) notFound();
  const lookups = await getSalesLookups(context.organization.id);
  const defaultAccount = lookups.cashAccounts.find((a) => a.system_key === "default_bank") ?? lookups.cashAccounts[0];

  return (
    <>
      <PageHeader title="Record payment" />
      <Card>
        <CardContent>
          <PaymentForm
            orgSlug={orgSlug}
            preselectInvoiceId={invoice}
            currency={context.organization.base_currency}
            lookups={lookups}
            defaultValues={{
              contactId: lookups.customers.some((c) => c.id === customer) ? customer! : "",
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
