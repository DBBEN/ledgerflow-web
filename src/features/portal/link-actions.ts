"use server";

import { revalidatePath } from "next/cache";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/supabase/env";

// A new portal link for a customer (the previous one stops working). The token is only ever
// shown here; the database keeps its hash.
export async function createPortalLink(orgSlug: string, contactId: string): Promise<ActionResult<{ url: string }>> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_portal_link", { p_contact_id: contactId });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}/sales/customers/${contactId}`);
  return { ok: true, data: { url: `${siteUrl()}/portal/${data}` } };
}

export async function revokePortalLink(orgSlug: string, contactId: string): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_portal_link", { p_contact_id: contactId });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}/sales/customers/${contactId}`);
  return { ok: true, data: undefined };
}
