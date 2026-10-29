"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult, type DbError } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { nullableArg } from "@/lib/supabase/rpc-args";
import { SALES_KINDS, segmentFor, type SalesKindKey } from "./kinds";
import { salesDocumentSchemaFor, toRpcSalesDocument } from "./schemas";
import { openInvoicesFor, type OpenInvoice } from "./queries";

function revalidateSales(orgSlug: string) {
  revalidatePath(`/o/${orgSlug}`, "layout");
}

const viewPath = (orgSlug: string, type: Parameters<typeof segmentFor>[0], id: string) =>
  `/o/${orgSlug}/sales/${segmentFor(type)}/${id}`;

export async function saveSalesDocument(
  orgSlug: string,
  kindKey: SalesKindKey,
  documentId: string | null,
  input: unknown,
  post: boolean,
): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const kind = SALES_KINDS[kindKey];
  const parsed = parseInput(salesDocumentSchemaFor(kind.type), input);
  if (!parsed.ok) return parsed;
  const rpc = toRpcSalesDocument(parsed.data);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_sales_document", {
    p_organization_id: organization.id,
    p_document_id: nullableArg(documentId),
    p_document_type: kind.type,
    p_header: rpc.header,
    p_lines: rpc.lines,
    p_post: post,
  });
  if (error) return fail(error);
  revalidateSales(orgSlug);
  redirect(viewPath(orgSlug, kind.type, data.id));
}

async function call<T>(orgSlug: string, run: (supabase: Awaited<ReturnType<typeof createClient>>) => PromiseLike<{ error: DbError; data?: T | null }>) {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error, data } = await run(supabase);
  if (error) return fail(error);
  revalidateSales(orgSlug);
  return { ok: true as const, data };
}

// The status after posting: pending_approval when it was sent for approval instead.
export async function postSalesDocument(orgSlug: string, documentId: string): Promise<ActionResult<{ status: string }>> {
  const r = await call(orgSlug, (s) => s.rpc("post_document", { p_document_id: documentId }));
  return r.ok ? { ok: true, data: { status: r.data?.status ?? "" } } : r;
}

export async function voidSalesDocument(orgSlug: string, documentId: string, reason: string): Promise<ActionResult> {
  const r = await call(orgSlug, (s) => s.rpc("void_document", { p_document_id: documentId, p_reason: reason }));
  return r.ok ? { ok: true, data: undefined } : r;
}

export async function deleteSalesDraft(orgSlug: string, documentId: string, listHref: string): Promise<ActionResult> {
  const r = await call(orgSlug, (s) => s.rpc("delete_draft_document", { p_document_id: documentId }));
  if (!r.ok) return r;
  redirect(listHref);
}

export async function markSent(orgSlug: string, documentId: string): Promise<ActionResult> {
  const r = await call(orgSlug, (s) => s.rpc("mark_document_sent", { p_document_id: documentId }));
  return r.ok ? { ok: true, data: undefined } : r;
}

export async function setQuoteStatus(orgSlug: string, documentId: string, status: "accepted" | "declined" | "open"): Promise<ActionResult> {
  const r = await call(orgSlug, (s) => s.rpc("set_quote_status", { p_document_id: documentId, p_status: status }));
  return r.ok ? { ok: true, data: undefined } : r;
}

export async function convertQuote(orgSlug: string, documentId: string): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("convert_quote_to_invoice", { p_document_id: documentId });
  if (error) return fail(error);
  revalidateSales(orgSlug);
  redirect(`/o/${orgSlug}/sales/invoices/${data.id}/edit`);
}

export async function setSalesOrderStatus(orgSlug: string, documentId: string, status: "open" | "closed"): Promise<ActionResult> {
  const r = await call(orgSlug, (s) => s.rpc("set_sales_order_status", { p_document_id: documentId, p_status: status }));
  return r.ok ? { ok: true, data: undefined } : r;
}

export async function convertQuoteToSalesOrder(orgSlug: string, documentId: string): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("convert_quote_to_sales_order", { p_document_id: documentId });
  if (error) return fail(error);
  revalidateSales(orgSlug);
  redirect(`/o/${orgSlug}/sales/sales-orders/${data.id}/edit`);
}

export async function convertSalesOrder(orgSlug: string, documentId: string): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("convert_sales_order_to_invoice", { p_document_id: documentId });
  if (error) return fail(error);
  revalidateSales(orgSlug);
  redirect(`/o/${orgSlug}/sales/invoices/${data.id}/edit`);
}

export async function applyCredit(
  orgSlug: string,
  sourceId: string,
  allocations: { targetDocumentId: string; amount: string }[],
  date: string,
  targets: "invoices" | "bills" = "invoices",
): Promise<ActionResult> {
  const rows = allocations
    .filter((a) => a.amount.trim() !== "")
    .map((a) => ({ target_document_id: a.targetDocumentId, amount: a.amount.replace(/,/g, "") }));
  if (rows.length === 0) return { ok: false, error: `Enter an amount for at least one of the ${targets}.` };
  const r = await call(orgSlug, (s) => s.rpc("apply_credit", { p_source_document_id: sourceId, p_allocations: rows, p_date: date }));
  return r.ok ? { ok: true, data: undefined } : r;
}

export async function removeAllocation(orgSlug: string, allocationId: string): Promise<ActionResult> {
  const r = await call(orgSlug, (s) => s.rpc("remove_allocation", { p_allocation_id: allocationId }));
  return r.ok ? { ok: true, data: undefined } : r;
}

export async function refundCredit(
  orgSlug: string,
  sourceId: string,
  input: { documentDate: string; cashAccountId: string; amount: string; reference: string; paymentMethod: string },
): Promise<ActionResult> {
  const r = await call(orgSlug, (s) =>
    s.rpc("refund_credit", {
      p_source_document_id: sourceId,
      p_header: {
        document_date: input.documentDate,
        cash_account_id: input.cashAccountId,
        amount: input.amount.replace(/,/g, ""),
        reference: input.reference,
        payment_method: input.paymentMethod,
      },
    }),
  );
  return r.ok ? { ok: true, data: undefined } : r;
}

// Client components fetch a customer's open invoices when applying credit or recording payments.
export async function getOpenInvoices(orgSlug: string, contactId: string): Promise<OpenInvoice[]> {
  const { organization } = await getOrgContext(orgSlug);
  return openInvoicesFor(organization.id, contactId);
}
