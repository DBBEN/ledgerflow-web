"use server";

import { redirect } from "next/navigation";
import { testPaymentsAllowed } from "@/lib/payments";
import { getPortalIntent, recordGatewayEvent, startPortalPayment } from "./server";

// Portal actions take the link's token; the database checks it on every call.

export async function payInvoice(token: string, documentId: string) {
  const result = await startPortalPayment(token, documentId);
  if ("error" in result) redirect(`/portal/${token}?error=${encodeURIComponent(result.error)}`);
  redirect(result.url);
}

// The test gateway's checkout page reports the outcome itself (development and tests only).
export async function finishTestCheckout(token: string, intentId: string, outcome: "paid" | "cancelled") {
  if (!testPaymentsAllowed()) redirect(`/portal/${token}`);
  const intent = await getPortalIntent(token, intentId);
  if (!intent || intent.provider !== "test" || !intent.provider_reference) redirect(`/portal/${token}`);
  await recordGatewayEvent("test", intent.provider_reference, outcome, outcome === "paid" ? String(intent.amount) : null);
  redirect(outcome === "paid" ? `/portal/${token}?paid=${intentId}` : `/portal/${token}`);
}
