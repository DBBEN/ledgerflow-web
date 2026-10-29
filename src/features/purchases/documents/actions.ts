"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult, type DbError } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { nullableArg } from "@/lib/supabase/rpc-args";
import { documentHref } from "@/features/documents/paths";
import { purchaseDocumentSchema, toRpcPurchaseDocument } from "./schemas";
import { openBillsFor, type OpenBill } from "./queries";

function revalidatePurchases(orgSlug: string) {
  revalidatePath(`/o/${orgSlug}`, "layout");
}

export async function savePurchaseDocument(orgSlug: string, documentId: string | null, input: unknown, post: boolean): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(purchaseDocumentSchema, input);
  if (!parsed.ok) return parsed;
  const rpc = toRpcPurchaseDocument(parsed.data);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_purchase_document", {
    p_organization_id: organization.id,
    p_document_id: nullableArg(documentId),
    p_document_type: parsed.data.documentType,
    p_header: rpc.header,
    p_lines: rpc.lines,
    p_post: post,
  });
  if (error) return fail(error);
  revalidatePurchases(orgSlug);
  redirect(documentHref(orgSlug, data.document_type, data.id));
}

async function call<T>(orgSlug: string, run: (supabase: Awaited<ReturnType<typeof createClient>>) => PromiseLike<{ error: DbError; data?: T | null }>) {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error, data } = await run(supabase);
  if (error) return fail(error);
  revalidatePurchases(orgSlug);
  return { ok: true as const, data };
}

// Posts a bill, expense or vendor credit; issues a purchase order.
// The status after posting: pending_approval when it was sent for approval instead.
export async function postPurchaseDocument(orgSlug: string, documentId: string): Promise<ActionResult<{ status: string }>> {
  const r = await call(orgSlug, (s) => s.rpc("post_document", { p_document_id: documentId }));
  return r.ok ? { ok: true, data: { status: r.data?.status ?? "" } } : r;
}

export async function voidPurchaseDocument(orgSlug: string, documentId: string, reason: string): Promise<ActionResult> {
  const r = await call(orgSlug, (s) => s.rpc("void_document", { p_document_id: documentId, p_reason: reason }));
  return r.ok ? { ok: true, data: undefined } : r;
}

export async function deletePurchaseDraft(orgSlug: string, documentId: string, listHref: string): Promise<ActionResult> {
  const r = await call(orgSlug, (s) => s.rpc("delete_draft_document", { p_document_id: documentId }));
  if (!r.ok) return r;
  redirect(listHref);
}

export async function setPurchaseOrderStatus(orgSlug: string, documentId: string, status: "open" | "closed"): Promise<ActionResult> {
  const r = await call(orgSlug, (s) => s.rpc("set_purchase_order_status", { p_document_id: documentId, p_status: status }));
  return r.ok ? { ok: true, data: undefined } : r;
}

export async function convertPurchaseOrder(orgSlug: string, documentId: string): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("convert_purchase_order_to_bill", { p_document_id: documentId });
  if (error) return fail(error);
  revalidatePurchases(orgSlug);
  redirect(`/o/${orgSlug}/purchases/bills/${data.id}/edit`);
}

// Client components fetch a vendor's open bills when applying credits or recording payments.
export async function getOpenBills(orgSlug: string, contactId: string): Promise<OpenBill[]> {
  const { organization } = await getOrgContext(orgSlug);
  return openBillsFor(organization.id, contactId);
}
