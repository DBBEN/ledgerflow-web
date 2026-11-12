"use server";

import { redirect } from "next/navigation";
import { reportPortalPayment } from "./server";

// The customer reports a payment from the portal; the database checks the token.
export async function reportPayment(token: string, documentId: string, formData: FormData) {
  const text = (key: string) => String(formData.get(key) ?? "").trim();
  const proof = formData.get("proof");
  const result = await reportPortalPayment(
    token,
    documentId,
    { amount: text("amount"), paidOn: text("paidOn"), paymentMethodId: text("paymentMethodId"), reference: text("reference"), note: text("note") },
    proof instanceof File ? proof : null,
  );
  if (!result.ok) redirect(`/portal/${token}/pay/${documentId}?error=${encodeURIComponent(result.error)}`);
  redirect(`/portal/${token}?reported=1`);
}
