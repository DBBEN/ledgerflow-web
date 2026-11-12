"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { nullableArg } from "@/lib/supabase/rpc-args";
import { bomSchema, productionOrderSchema, toRpcBom, toRpcProductionOrder } from "./schemas";

export async function saveBom(orgSlug: string, bomId: string | null, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(bomSchema, input);
  if (!parsed.ok) return parsed;
  const rpc = toRpcBom(parsed.data);
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_bom", {
    p_organization_id: organization.id,
    p_bom_id: nullableArg(bomId),
    p_bom: rpc.bom,
    p_components: rpc.components,
    p_operations: rpc.operations,
  });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}/inventory`, "layout");
  redirect(`/o/${orgSlug}/inventory/boms`);
}

// Saves a production order as planned, or completes it (posting stock and cost).
export async function saveProductionOrder(orgSlug: string, documentId: string | null, input: unknown, complete: boolean): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(productionOrderSchema, input);
  if (!parsed.ok) return parsed;
  const rpc = toRpcProductionOrder(parsed.data);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_production_order", {
    p_organization_id: organization.id,
    p_document_id: nullableArg(documentId),
    p_header: rpc.header,
    p_components: rpc.components,
    p_operations: rpc.operations,
    p_complete: complete,
  });
  if (error || !data) return fail(error);
  revalidatePath(`/o/${orgSlug}/inventory`, "layout");
  redirect(`/o/${orgSlug}/inventory/production/${data.id}`);
}

export async function completeProductionOrder(orgSlug: string, documentId: string): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("complete_production_order", { p_document_id: documentId });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}/inventory`, "layout");
  return { ok: true, data: undefined };
}

export async function deleteProductionDraft(orgSlug: string, documentId: string): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_draft_document", { p_document_id: documentId });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}/inventory`, "layout");
  redirect(`/o/${orgSlug}/inventory/production`);
}
