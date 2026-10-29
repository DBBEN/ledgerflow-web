import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { siteUrl } from "@/lib/supabase/env";
import { gateway } from "@/lib/payments";

// The customer portal has no sign-in: these helpers pass the link's token to the portal_*
// functions, which only the service role may call and which check the token (ADR-0016).

export type PortalDocument = {
  id: string;
  type: "invoice" | "credit_note";
  number: string;
  date: string;
  due_date: string | null;
  status: string;
  currency: string;
  total: string;
  balance: string;
};

export type PortalSummary = {
  organization: { name: string };
  customer: { name: string; currency: string };
  online_payments: boolean;
  provider: string | null;
  documents: PortalDocument[];
};

export async function getPortalSummary(token: string): Promise<PortalSummary | null> {
  const { data, error } = await createAdminClient().rpc("portal_summary", { p_token: token });
  if (error || !data) return null;
  const summary = data as unknown as PortalSummary;
  return { ...summary, documents: summary.documents.map((d) => ({ ...d, total: String(d.total), balance: String(d.balance) })) };
}

// Whether an invoice can be paid online: payments on, the gateway configured here, and able to
// charge the invoice's currency.
export function canPayOnline(summary: PortalSummary, document: PortalDocument) {
  const g = summary.online_payments ? gateway(summary.provider) : null;
  return Boolean(g && g.currencies.includes(document.currency) && document.type === "invoice" && Number(document.balance) > 0);
}

// Creates the payment intent and the gateway's checkout; returns where to send the customer.
export async function startPortalPayment(token: string, documentId: string): Promise<{ url: string } | { error: string }> {
  const admin = createAdminClient();
  const { data: intent, error } = await admin.rpc("portal_start_payment", { p_token: token, p_document_id: documentId });
  if (error || !intent) return { error: error?.message ?? "This invoice can't be paid online." };
  const g = gateway(intent.provider);
  if (!g || !g.currencies.includes(intent.currency_code)) return { error: "Online payment is not available for this invoice." };
  const { data: doc } = await admin.from("documents").select("number").eq("id", documentId).single();
  const base = `${siteUrl()}/portal/${token}`;
  try {
    const checkout = await g.createCheckout({
      intentId: intent.id,
      amount: String(intent.amount),
      currency: intent.currency_code,
      description: `Invoice ${doc?.number ?? ""}`.trim(),
      successUrl: `${base}?paid=${intent.id}`,
      cancelUrl: base,
      testCheckoutUrl: `${base}/checkout/${intent.id}`,
    });
    const { error: attachError } = await admin.rpc("attach_payment_checkout", {
      p_intent_id: intent.id,
      p_reference: checkout.reference,
      p_checkout_url: checkout.url,
    });
    if (attachError) return { error: attachError.message };
    return { url: checkout.url };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "The payment provider is not responding." };
  }
}

export async function getPortalIntent(token: string, intentId: string) {
  const { data, error } = await createAdminClient().rpc("portal_payment_intent", { p_token: token, p_intent_id: intentId });
  return error ? null : data;
}

// A gateway outcome (webhook or the test checkout): records the payment once.
export async function recordGatewayEvent(provider: string, reference: string, status: "paid" | "failed" | "cancelled", amount: string | null) {
  const { data, error } = await createAdminClient().rpc("record_gateway_payment", {
    p_provider: provider,
    p_reference: reference,
    p_status: status,
    p_amount: amount as unknown as number,
  });
  if (error) throw new Error(error.message);
  return data;
}
