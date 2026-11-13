"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseInput } from "@/lib/action";
import { fail, messageForDbError, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { nullableArg } from "@/lib/supabase/rpc-args";
import { itemSchema, toItemArg } from "./schemas";

const path = (orgSlug: string) => `/o/${orgSlug}/inventory/items`;
const NO_PERMISSION = { ok: false as const, error: "You don't have permission to do that." };

export async function saveItem(orgSlug: string, itemId: string | null, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(itemSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_item", {
    p_organization_id: organization.id,
    p_item_id: nullableArg(itemId),
    p_item: toItemArg(parsed.data),
    p_process_ids: parsed.data.canMake ? parsed.data.processIds : [],
  });
  if (error) return fail(error);
  revalidatePath(path(orgSlug), "layout");
  redirect(path(orgSlug));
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
  revalidatePath(path(orgSlug), "layout");
  return { ok: true, data: undefined };
}

const unitSchema = z.object({ code: z.string().trim().min(1, "Enter a unit").max(20), name: z.string().trim().max(60) });

// "Add new" in the unit dropdown. Returns the unit's code (an existing one if it matches).
export async function addUnit(orgSlug: string, input: unknown): Promise<ActionResult<string>> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(unitSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("add_unit_of_measure", {
    p_organization_id: organization.id,
    p_code: parsed.data.code,
    p_name: parsed.data.name,
  });
  if (error) return fail(error);
  return { ok: true, data };
}

const incomeAccountSchema = z.object({ name: z.string().trim().min(1, "Enter a name").max(120), parentId: z.string() });

// "Create new" next to the income account: a sales category (under an income account) or an
// account just for this item.
export async function createIncomeAccount(orgSlug: string, input: unknown): Promise<ActionResult<{ id: string; code: string; name: string }>> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(incomeAccountSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_income_account", {
    p_organization_id: organization.id,
    p_name: parsed.data.name,
    p_parent_id: nullableArg(parsed.data.parentId || null),
  });
  if (error || !data) return fail(error);
  return { ok: true, data: { id: data.id, code: data.code, name: data.name } };
}

// CSV rows reference accounts and tax codes by code; imported items are for selling.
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
      name: r.name ?? "",
      sku: r.sku ?? "",
      barcode: "",
      kind: r.item_type === "service" || !r.item_type ? "service" : "goods",
      trackInventory: r.item_type === "inventory",
      unit: r.unit ?? "",
      imagePath: "",
      canSell: true,
      canPurchase: !!r.purchase_price,
      canMake: false,
      showInPos: false,
      description: r.description ?? "",
      salesPrice: r.sales_price ?? "",
      salesAccountId: accountId ?? "",
      salesTaxCodeId: taxId ?? "",
      purchaseDescription: "",
      purchasePrice: r.purchase_price ?? "",
      purchaseAccountId: "",
      purchaseTaxCodeId: "",
      preferredVendorId: "",
      processIds: [],
    });
    if (!parsed.success) {
      errors.push({ row: i + 2, message: parsed.error.issues[0]?.message ?? "Invalid row" });
      continue;
    }
    const { error } = await supabase.rpc("save_item", {
      p_organization_id: organization.id,
      p_item_id: nullableArg<string>(null),
      p_item: toItemArg(parsed.data),
      p_process_ids: [],
    });
    if (error) errors.push({ row: i + 2, message: messageForDbError(error) });
    else imported++;
  }
  revalidatePath(path(orgSlug), "layout");
  return { ok: true, data: { imported, errors } };
}
