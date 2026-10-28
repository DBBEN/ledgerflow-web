"use server";

import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { SYSTEM_ONLY_SUBTYPES, accountSchema, accountTypeOf } from "./schemas";

function path(orgSlug: string) {
  return `/o/${orgSlug}/accountant/accounts`;
}

export async function createAccount(orgSlug: string, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(accountSchema, input);
  if (!parsed.ok) return parsed;
  const v = parsed.data;
  if (SYSTEM_ONLY_SUBTYPES.includes(v.accountSubtype)) {
    return { ok: false, error: "That account type is managed by LedgerFlow; choose another type." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("accounts").insert({
    organization_id: organization.id,
    code: v.code,
    name: v.name,
    account_type: accountTypeOf(v.accountSubtype),
    account_subtype: v.accountSubtype,
    parent_id: v.parentId,
    description: v.description || null,
  });
  if (error) return fail(error);
  revalidatePath(path(orgSlug));
  return { ok: true, data: undefined };
}

export async function updateAccount(orgSlug: string, accountId: string, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(accountSchema, input);
  if (!parsed.ok) return parsed;
  const v = parsed.data;

  const supabase = await createClient();
  const { data: current } = await supabase.from("accounts").select("system_key, account_subtype").eq("id", accountId).maybeSingle();
  if (!current) return { ok: false, error: "Account not found." };
  if (!current.system_key && SYSTEM_ONLY_SUBTYPES.includes(v.accountSubtype)) {
    return { ok: false, error: "That account type is managed by LedgerFlow; choose another type." };
  }

  const { data, error } = await supabase
    .from("accounts")
    .update({
      code: v.code,
      name: v.name,
      account_type: accountTypeOf(v.accountSubtype),
      account_subtype: v.accountSubtype,
      parent_id: v.parentId,
      description: v.description || null,
    })
    .eq("id", accountId)
    .eq("organization_id", organization.id)
    .select("id");
  if (error) return fail(error);
  // RLS filters rows the user may not update, so "no rows" means no permission.
  if (!data?.length) return { ok: false, error: "You don't have permission to do that." };
  revalidatePath(path(orgSlug));
  return { ok: true, data: undefined };
}

export async function setAccountActive(orgSlug: string, accountId: string, active: boolean): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("accounts")
    .update({ is_active: active })
    .eq("id", accountId)
    .eq("organization_id", organization.id)
    .select("id");
  if (error) return fail(error);
  if (!data?.length) return { ok: false, error: "You don't have permission to do that." };
  revalidatePath(path(orgSlug));
  return { ok: true, data: undefined };
}
