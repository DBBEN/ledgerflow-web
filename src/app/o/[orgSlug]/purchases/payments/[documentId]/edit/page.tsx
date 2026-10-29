import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { toDecimal } from "@/lib/money";
import { trimRate } from "@/features/currencies/rates";
import { createClient } from "@/lib/supabase/server";
import { decimalForInput } from "@/features/sales/documents/form-defaults";
import { getPurchaseLookups } from "@/features/purchases/lookups";
import { VendorPaymentForm } from "@/features/purchases/payments/components/vendor-payment-form";

export const metadata: Metadata = { title: "Edit payment" };

export default async function EditVendorPaymentPage({ params }: { params: Promise<{ orgSlug: string; documentId: string }> }) {
  const { orgSlug, documentId } = await params;
  const context = await getOrgContext(orgSlug);
  if (!can(context, "purchases.documents.post")) notFound();
  const supabase = await createClient();
  const { data: payment } = await supabase
    .from("documents")
    .select("id, number, status, document_type, contact_id, document_date, cash_account_id, total::text, reference, payment_method, notes, exchange_rate::text")
    .eq("organization_id", context.organization.id)
    .eq("id", documentId)
    .maybeSingle();
  if (!payment || payment.document_type !== "vendor_payment" || payment.status !== "posted") notFound();
  const lookups = await getPurchaseLookups(context.organization.id);

  return (
    <>
      <PageHeader title={`Edit ${payment.number}`} description="Saving reverses the original entry and posts the corrected payment." />
      <Card>
        <CardContent>
          <VendorPaymentForm
            orgSlug={orgSlug}
            paymentId={payment.id}
            currency={context.organization.base_currency}
            lookups={lookups}
            defaultValues={{
              contactId: payment.contact_id ?? "",
              documentDate: payment.document_date,
              cashAccountId: payment.cash_account_id ?? "",
              amount: decimalForInput(payment.total),
              reference: payment.reference ?? "",
              paymentMethod: payment.payment_method ?? "",
              notes: payment.notes ?? "",
              exchangeRate: toDecimal(payment.exchange_rate).equals(1) ? "" : trimRate(payment.exchange_rate),
              allocations: [],
            }}
          />
        </CardContent>
      </Card>
    </>
  );
}
