"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { nullableArg } from "@/lib/supabase/rpc-args";
import { journalDraftSchema, journalSchema, openingBalancesSchema, toRpcLines } from "./schemas";

const journalsPath = (orgSlug: string) => `/o/${orgSlug}/accountant/journals`;

function revalidateLedger(orgSlug: string) {
  revalidatePath(`/o/${orgSlug}`, "layout");
}

// Saves a manual journal. `post` posts a draft after saving; saving a posted journal
// re-posts it (the database reverses the old entry and posts the new one).
export async function saveJournal(
  orgSlug: string,
  documentId: string | null,
  input: unknown,
  post: boolean,
): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const supabase = await createClient();

  let isPosted = false;
  if (documentId) {
    const { data } = await supabase.from("documents").select("status").eq("id", documentId).maybeSingle();
    isPosted = data?.status === "posted";
  }

  const parsed = parseInput(post || isPosted ? journalSchema : journalDraftSchema, input);
  if (!parsed.ok) return parsed;
  const v = parsed.data;

  const { data, error } = await supabase.rpc("save_journal_document", {
    p_organization_id: organization.id,
    p_document_id: nullableArg(documentId),
    p_document_type: "journal",
    p_document_date: v.documentDate,
    p_reference: v.reference,
    p_notes: v.notes,
    p_lines: toRpcLines(v.lines),
    p_post: post,
  });
  if (error) return fail(error);

  revalidateLedger(orgSlug);
  redirect(`${journalsPath(orgSlug)}/${data.id}`);
}

export async function postJournal(orgSlug: string, documentId: string): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("post_document", { p_document_id: documentId });
  if (error) return fail(error);
  revalidateLedger(orgSlug);
  return { ok: true, data: undefined };
}

export async function voidJournal(orgSlug: string, documentId: string, reason: string): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("void_document", { p_document_id: documentId, p_reason: reason });
  if (error) return fail(error);
  revalidateLedger(orgSlug);
  return { ok: true, data: undefined };
}

export async function deleteDraftJournal(orgSlug: string, documentId: string, redirectTo: string): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_draft_document", { p_document_id: documentId });
  if (error) return fail(error);
  revalidateLedger(orgSlug);
  redirect(redirectTo);
}

export async function saveOpeningBalances(
  orgSlug: string,
  documentId: string | null,
  input: unknown,
  post: boolean,
): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(openingBalancesSchema, input);
  if (!parsed.ok) return parsed;

  const supabase = await createClient();
  const { error } = await supabase.rpc("save_journal_document", {
    p_organization_id: organization.id,
    p_document_id: nullableArg(documentId),
    p_document_type: "opening_balance",
    p_document_date: nullableArg<string>(null),
    p_reference: "Opening balances",
    p_notes: "",
    p_lines: toRpcLines(parsed.data.lines),
    p_post: post,
  });
  if (error) return fail(error);
  revalidateLedger(orgSlug);
  return { ok: true, data: undefined };
}
