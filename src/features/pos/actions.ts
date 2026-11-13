"use server";

import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { nullableArg, numericArg } from "@/lib/supabase/rpc-args";
import { closeSessionSchema, openSessionSchema, registerSchema, saleSchema, toRpcSale } from "./schemas";

export async function saveRegister(orgSlug: string, registerId: string | null, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(registerSchema, input);
  if (!parsed.ok) return parsed;
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_pos_register", {
    p_organization_id: organization.id,
    p_register_id: nullableArg(registerId),
    p_register: {
      name: v.name,
      warehouse_id: v.warehouseId,
      cash_account_id: v.cashAccountId,
      card_account_id: v.cardAccountId,
      receipt_footer: v.receiptFooter,
      is_active: v.isActive,
    },
  });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}/settings/pos`);
  return { ok: true, data: undefined };
}

export async function openSession(orgSlug: string, input: unknown): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const parsed = parseInput(openSessionSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { error } = await supabase.rpc("open_pos_session", {
    p_register_id: parsed.data.registerId,
    p_opening_float: numericArg(parsed.data.openingFloat.replace(/,/g, "")),
  });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}/pos`, "layout");
  return { ok: true, data: undefined };
}

export type SaleResult = { documentId: string; number: string; total: string; change: string };

// One sale: posts the sales receipt and returns what the till shows next.
export async function recordSale(orgSlug: string, sessionId: string, input: unknown): Promise<ActionResult<SaleResult>> {
  await getOrgContext(orgSlug);
  const parsed = parseInput(saleSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("pos_sale", { p_session_id: sessionId, p_sale: toRpcSale(parsed.data) });
  if (error || !data) return fail(error);
  const { data: doc } = await supabase.from("documents").select("number, total::text, pos_change::text").eq("id", data.id).single();
  revalidatePath(`/o/${orgSlug}/pos`, "layout");
  return { ok: true, data: { documentId: data.id, number: doc?.number ?? "", total: doc?.total ?? "0", change: doc?.pos_change ?? "0" } };
}

export async function closeSession(orgSlug: string, sessionId: string, input: unknown): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const parsed = parseInput(closeSessionSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_pos_session", {
    p_session_id: sessionId,
    p_counted_cash: numericArg(parsed.data.countedCash.replace(/,/g, "")),
    p_notes: parsed.data.notes,
  });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}/pos`, "layout");
  return { ok: true, data: undefined };
}
