"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { nullableArg } from "@/lib/supabase/rpc-args";
import { inventorySettingsSchema, STOCK_KINDS, stockDocumentSchema, toRpcStockDocument, warehouseSchema } from "./schemas";

export async function saveWarehouse(orgSlug: string, warehouseId: string | null, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(warehouseSchema, input);
  if (!parsed.ok) return parsed;
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_warehouse", {
    p_organization_id: organization.id,
    p_warehouse_id: nullableArg(warehouseId),
    p_warehouse: { code: v.code, name: v.name, address: v.address, parent_id: v.parentId, is_default: v.isDefault, is_active: v.isActive },
  });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}/inventory`, "layout");
  return { ok: true, data: undefined };
}

// Adjustments and transfers post when saved; editing reverses and re-posts.
export async function saveStockDocument(orgSlug: string, documentId: string | null, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(stockDocumentSchema, input);
  if (!parsed.ok) return parsed;
  const rpc = toRpcStockDocument(parsed.data);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_stock_document", {
    p_organization_id: organization.id,
    p_document_id: nullableArg(documentId),
    p_document_type: parsed.data.documentType,
    p_header: rpc.header,
    p_lines: rpc.lines,
  });
  if (error || !data) return fail(error);
  const base = `/o/${orgSlug}/inventory/${STOCK_KINDS[parsed.data.documentType].segment}`;
  revalidatePath(`/o/${orgSlug}/inventory`, "layout");
  redirect(`${base}/${data.id}`);
}

export async function voidStockDocument(orgSlug: string, documentId: string, reason: string): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("void_document", { p_document_id: documentId, p_reason: reason });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}/inventory`, "layout");
  return { ok: true, data: undefined };
}

export async function saveInventorySettings(orgSlug: string, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(inventorySettingsSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_inventory_settings", {
    p_organization_id: organization.id,
    p_costing_method: parsed.data.costingMethod,
    p_allow_negative_stock: parsed.data.allowNegativeStock,
  });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}/settings/inventory`);
  return { ok: true, data: undefined };
}
