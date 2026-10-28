"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";

const termSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(60),
  kind: z.enum(["due_on_receipt", "net_days", "end_of_month"]),
  days: z.coerce.number().int().min(0).max(365),
});

const NO_PERMISSION = { ok: false as const, error: "You don't have permission to do that." };
const path = (orgSlug: string) => `/o/${orgSlug}/settings/payment-terms`;

export async function addPaymentTerm(orgSlug: string, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(termSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { error } = await supabase.from("payment_terms").insert({
    organization_id: organization.id,
    name: parsed.data.name,
    kind: parsed.data.kind,
    days: parsed.data.kind === "due_on_receipt" ? 0 : parsed.data.days,
  });
  if (error) return fail(error);
  revalidatePath(path(orgSlug));
  return { ok: true, data: undefined };
}

export async function setDefaultPaymentTerm(orgSlug: string, termId: string): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const supabase = await createClient();
  // One default per organization (unique index): clear first, then set.
  const { error: clearError } = await supabase.from("payment_terms").update({ is_default: false }).eq("organization_id", organization.id).eq("is_default", true);
  if (clearError) return fail(clearError);
  const { data, error } = await supabase.from("payment_terms").update({ is_default: true }).eq("id", termId).eq("organization_id", organization.id).select("id");
  if (error) return fail(error);
  if (!data?.length) return NO_PERMISSION;
  revalidatePath(path(orgSlug));
  return { ok: true, data: undefined };
}

export async function setPaymentTermActive(orgSlug: string, termId: string, active: boolean): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("payment_terms")
    .update({ is_active: active, ...(active ? {} : { is_default: false }) })
    .eq("id", termId)
    .eq("organization_id", organization.id)
    .select("id");
  if (error) return fail(error);
  if (!data?.length) return NO_PERMISSION;
  revalidatePath(path(orgSlug));
  return { ok: true, data: undefined };
}
