"use server";

import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { nullableArg } from "@/lib/supabase/rpc-args";
import { ATTACHMENT_BUCKET } from "@/features/attachments/queries";
import { paymentMethodSchema } from "./schemas";

const path = (orgSlug: string) => `/o/${orgSlug}/settings/payment-methods`;

export async function savePaymentMethod(orgSlug: string, methodId: string | null, input: unknown, previousQr: string | null): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(paymentMethodSchema, input);
  if (!parsed.ok) return parsed;
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_payment_method", {
    p_organization_id: organization.id,
    p_method_id: nullableArg(methodId),
    p_method: {
      kind: v.kind,
      name: v.name,
      account_name: v.accountName,
      account_number: v.accountNumber,
      instructions: v.instructions,
      deposit_account_id: v.depositAccountId,
      qr_path: v.qrPath || null,
      is_active: v.isActive,
    },
  });
  if (error) return fail(error);
  // A replaced or removed QR image is no longer needed.
  if (previousQr && previousQr !== v.qrPath) await supabase.storage.from(ATTACHMENT_BUCKET).remove([previousQr]);
  revalidatePath(path(orgSlug));
  return { ok: true, data: undefined };
}

export async function deletePaymentMethod(orgSlug: string, methodId: string): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { data: qr, error } = await supabase.rpc("delete_payment_method", { p_method_id: methodId });
  if (error) return fail(error);
  if (qr) await supabase.storage.from(ATTACHMENT_BUCKET).remove([qr]);
  revalidatePath(path(orgSlug));
  return { ok: true, data: undefined };
}
