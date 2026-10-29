"use server";

import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { approvalSettingsSchema, toStoredSettings } from "./schemas";

async function rpc(orgSlug: string, run: (s: Awaited<ReturnType<typeof createClient>>) => PromiseLike<{ error: { code?: string; message?: string } | null }>): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await run(supabase);
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}`, "layout");
  return { ok: true, data: undefined };
}

export async function approveDocument(orgSlug: string, documentId: string) {
  return rpc(orgSlug, (s) => s.rpc("approve_document", { p_document_id: documentId }));
}

export async function rejectDocument(orgSlug: string, documentId: string, reason: string) {
  return rpc(orgSlug, (s) => s.rpc("reject_document", { p_document_id: documentId, p_reason: reason }));
}

export async function withdrawApprovalRequest(orgSlug: string, documentId: string) {
  return rpc(orgSlug, (s) => s.rpc("withdraw_approval_request", { p_document_id: documentId }));
}

export async function saveApprovalSettings(orgSlug: string, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(approvalSettingsSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organization_settings")
    .update({ approvals: toStoredSettings(parsed.data) })
    .eq("organization_id", organization.id)
    .select("organization_id");
  if (error) return fail(error);
  if (!data?.length) return { ok: false, error: "You don't have permission to do that." };
  revalidatePath(`/o/${orgSlug}`, "layout");
  return { ok: true, data: undefined };
}
