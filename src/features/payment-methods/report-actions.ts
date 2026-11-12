"use server";

import { revalidatePath } from "next/cache";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";

// Confirms a payment a customer reported: records it as a customer payment.
export async function confirmPaymentReport(
  orgSlug: string,
  reportId: string,
  input: { documentDate: string; cashAccountId: string; exchangeRate: string },
): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_payment_report", {
    p_report_id: reportId,
    p_header: { document_date: input.documentDate, cash_account_id: input.cashAccountId, exchange_rate: input.exchangeRate.replace(/,/g, "") },
  });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}`, "layout");
  return { ok: true, data: undefined };
}

export async function declinePaymentReport(orgSlug: string, reportId: string, reason: string): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("decline_payment_report", { p_report_id: reportId, p_reason: reason });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}`, "layout");
  return { ok: true, data: undefined };
}
