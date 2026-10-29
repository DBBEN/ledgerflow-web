"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, messageForDbError, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { nullableArg } from "@/lib/supabase/rpc-args";
import { contactFromCsv, contactSchema, toRpcContact, type ContactRole } from "./schemas";

const base = (orgSlug: string, role: ContactRole) => (role === "vendor" ? `/o/${orgSlug}/purchases/vendors` : `/o/${orgSlug}/sales/customers`);

export async function saveContact(orgSlug: string, role: ContactRole, contactId: string | null, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(contactSchema, input);
  if (!parsed.ok) return parsed;
  const rpc = toRpcContact(parsed.data);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_contact", {
    p_organization_id: organization.id,
    p_contact_id: nullableArg(contactId),
    p_contact: rpc.contact,
    p_persons: rpc.persons,
    p_addresses: rpc.addresses,
  });
  if (error) return fail(error);
  revalidatePath(base(orgSlug, role));
  redirect(`${base(orgSlug, role)}/${data.id}`);
}

export async function setContactActive(orgSlug: string, contactId: string, active: boolean): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("contacts")
    .update({ is_active: active })
    .eq("id", contactId)
    .eq("organization_id", organization.id)
    .select("id");
  if (error) return fail(error);
  if (!data?.length) return { ok: false, error: "You don't have permission to do that." };
  revalidatePath(`/o/${orgSlug}`, "layout");
  return { ok: true, data: undefined };
}

// Imports parsed CSV rows one by one; each row succeeds or fails on its own.
export async function importContacts(
  orgSlug: string,
  role: ContactRole,
  rows: Record<string, string>[],
): Promise<ActionResult<{ imported: number; errors: { row: number; message: string }[] }>> {
  const { organization } = await getOrgContext(orgSlug);
  if (rows.length > 1000) return { ok: false, error: "Import at most 1,000 rows at a time." };
  const supabase = await createClient();
  const errors: { row: number; message: string }[] = [];
  let imported = 0;

  for (const [i, row] of rows.entries()) {
    const parsed = contactSchema.safeParse(contactFromCsv(row, role));
    if (!parsed.success) {
      errors.push({ row: i + 2, message: parsed.error.issues[0]?.message ?? "Invalid row" });
      continue;
    }
    const rpc = toRpcContact(parsed.data);
    const { error } = await supabase.rpc("save_contact", {
      p_organization_id: organization.id,
      p_contact_id: nullableArg<string>(null),
      p_contact: rpc.contact,
      p_persons: rpc.persons,
      p_addresses: rpc.addresses,
    });
    if (error) errors.push({ row: i + 2, message: messageForDbError(error) });
    else imported++;
  }
  revalidatePath(base(orgSlug, role));
  return { ok: true, data: { imported, errors } };
}
