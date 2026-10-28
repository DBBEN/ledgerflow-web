"use server";

import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, messageForDbError, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { itemSchema, toItemRow } from "./schemas";

const path = (orgSlug: string) => `/o/${orgSlug}/items`;
const NO_PERMISSION = { ok: false as const, error: "You don't have permission to do that." };

export async function saveItem(orgSlug: string, itemId: string | null, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(itemSchema, input);
  if (!parsed.ok) return parsed;
  const row = toItemRow(parsed.data);
  const supabase = await createClient();

  if (itemId) {
    const { data, error } = await supabase
      .from("items")
      .update(row)
      .eq("id", itemId)
      .eq("organization_id", organization.id)
      .select("id");
    if (error) return fail(error);
    if (!data?.length) return NO_PERMISSION;
  } else {
    const { error } = await supabase.from("items").insert({ ...row, organization_id: organization.id });
    if (error) return fail(error);
  }
  revalidatePath(path(orgSlug));
  return { ok: true, data: undefined };
}

export async function setItemActive(orgSlug: string, itemId: string, active: boolean): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("items")
    .update({ is_active: active })
    .eq("id", itemId)
    .eq("organization_id", organization.id)
    .select("id");
  if (error) return fail(error);
  if (!data?.length) return NO_PERMISSION;
  revalidatePath(path(orgSlug));
  return { ok: true, data: undefined };
}

// CSV rows reference accounts and tax codes by code.
export async function importItems(
  orgSlug: string,
  rows: Record<string, string>[],
): Promise<ActionResult<{ imported: number; errors: { row: number; message: string }[] }>> {
  const { organization } = await getOrgContext(orgSlug);
  if (rows.length > 1000) return { ok: false, error: "Import at most 1,000 rows at a time." };
  const supabase = await createClient();
  const [{ data: accounts }, { data: codes }] = await Promise.all([
    supabase.from("accounts").select("id, code, account_type").eq("organization_id", organization.id),
    supabase.from("tax_codes").select("id, code, kind").eq("organization_id", organization.id),
  ]);
  const accountByCode = new Map((accounts ?? []).filter((a) => a.account_type === "income").map((a) => [a.code, a.id]));
  const taxByCode = new Map((codes ?? []).filter((c) => c.kind === "vat").map((c) => [c.code.toUpperCase(), c.id]));

  const errors: { row: number; message: string }[] = [];
  let imported = 0;
  for (const [i, r] of rows.entries()) {
    const accountId = r.sales_account_code ? accountByCode.get(r.sales_account_code) : "";
    const taxId = r.sales_tax_code ? taxByCode.get(r.sales_tax_code.toUpperCase()) : "";
    if (accountId === undefined) {
      errors.push({ row: i + 2, message: `No income account with code ${r.sales_account_code}` });
      continue;
    }
    if (taxId === undefined) {
      errors.push({ row: i + 2, message: `No VAT code ${r.sales_tax_code}` });
      continue;
    }
    const parsed = itemSchema.safeParse({
      itemType: r.item_type === "non_inventory" ? "non_inventory" : "service",
      name: r.name ?? "",
      sku: r.sku ?? "",
      description: r.description ?? "",
      unit: r.unit ?? "",
      salesPrice: r.sales_price ?? "",
      salesAccountId: accountId ?? "",
      salesTaxCodeId: taxId ?? "",
    });
    if (!parsed.success) {
      errors.push({ row: i + 2, message: parsed.error.issues[0]?.message ?? "Invalid row" });
      continue;
    }
    const { error } = await supabase.from("items").insert({ ...toItemRow(parsed.data), organization_id: organization.id });
    if (error) errors.push({ row: i + 2, message: messageForDbError(error) });
    else imported++;
  }
  revalidatePath(path(orgSlug));
  return { ok: true, data: { imported, errors } };
}
