import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import type { Database, Enums } from "@/lib/db.types";

const LIST_COLUMNS =
  "id, document_type, number, status, document_date, due_date, expiry_date, reference, total::text, balance_due::text, sent_at, contact_id, currency_code, contacts(display_name)";

export async function listSalesDocuments(
  organizationId: string,
  type: Enums<"document_type"> | Enums<"document_type">[],
  options: { status?: string; contactId?: string; limit?: number } = {},
) {
  const supabase = await createClient();
  let query = supabase
    .from("documents")
    .select(LIST_COLUMNS)
    .eq("organization_id", organizationId)
    .in("document_type", Array.isArray(type) ? type : [type])
    .order("document_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(options.limit ?? 300);
  if (options.contactId) query = query.eq("contact_id", options.contactId);
  if (options.status === "overdue") {
    query = query.in("status", ["open", "partially_paid"]).lt("due_date", new Date().toISOString().slice(0, 10));
  } else if (options.status === "unpaid") {
    query = query.in("status", ["open", "partially_paid"]);
  } else if (options.status) {
    query = query.eq("status", options.status as Enums<"document_status">);
  }
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

export type SalesDocumentList = Awaited<ReturnType<typeof listSalesDocuments>>;

// Reads as the signed-in user, or with the client given (the scheduled job's admin client).
export async function getSalesDocument(organizationId: string, documentId: string, client?: SupabaseClient<Database>) {
  const supabase = client ?? (await createClient());
  const { data: doc, error } = await supabase
    .from("documents")
    .select(
      "id, document_type, number, status, document_date, due_date, expiry_date, reference, notes, terms_text, prices_include_tax, is_opening, contact_id, payment_terms_id, tax_profile_id, subtotal::text, discount_total::text, vatable_amount::text, vat_exempt_amount::text, zero_rated_amount::text, tax_total::text, withholding_total::text, percentage_tax_total::text, total::text, balance_due::text, contact_snapshot, sent_at, posted_at, void_reason, currency_code, cash_account_id, payment_method, current_entry_id, recurring_schedule_id, exchange_rate::text, submitted_at, submitted_by, approved_at, approved_by, approval_note",
    )
    .eq("organization_id", organizationId)
    .eq("id", documentId)
    .maybeSingle();
  // A failed query (e.g. a migration not applied yet) is an error, not a missing document.
  if (error) throw new Error(error.message);
  if (!doc) return null;

  const [lines, contact, allocations, relations, emails] = await Promise.all([
    supabase
      .from("document_lines")
      .select(
        "line_no, item_id, warehouse_id, description, quantity::text, unit_price::text, discount_rate::text, account_id, tax_code_id, withholding_code_id, vat_treatment, tax_rate::text, line_amount::text, net_amount::text, tax_amount::text, gross_amount::text, withholding_amount::text, items(name), accounts(code, name), tax_codes!document_lines_tax_code_id_organization_id_fkey(code, description)",
      )
      .eq("document_id", documentId)
      .order("line_no"),
    supabase.from("contacts").select("id, display_name, email, is_withholding_agent").eq("id", doc.contact_id ?? "").maybeSingle(),
    supabase
      .from("allocations")
      .select(
        "id, allocation_date, amount::text, withholding_amount::text, reversed_at, source_document_id, target_document_id, journal_entry_id, source:documents!allocations_source_document_id_organization_id_fkey(id, number, document_type, status, current_entry_id), target:documents!allocations_target_document_id_organization_id_fkey(id, number, document_type, status)",
      )
      .or(`source_document_id.eq.${documentId},target_document_id.eq.${documentId}`)
      .is("reversed_at", null)
      .order("allocation_date"),
    supabase
      .from("document_relations")
      .select(
        "relation, from:documents!document_relations_from_document_id_organization_id_fkey(id, number, document_type, status), to:documents!document_relations_to_document_id_organization_id_fkey(id, number, document_type, status)",
      )
      .or(`from_document_id.eq.${documentId},to_document_id.eq.${documentId}`),
    supabase.from("email_messages").select("id, to_addresses, subject, status, error, created_at").eq("document_id", documentId).order("created_at", { ascending: false }),
  ]);

  return {
    doc,
    lines: lines.data ?? [],
    contact: contact.data,
    allocations: allocations.data ?? [],
    relations: relations.data ?? [],
    emails: emails.data ?? [],
  };
}

export type SalesDocumentDetail = NonNullable<Awaited<ReturnType<typeof getSalesDocument>>>;

// Open invoices of a customer from the ledger (for payments and applying credits).
export async function openInvoicesFor(organizationId: string, contactId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .rpc("ar_aging", { p_organization_id: organizationId, p_as_of: "9999-12-31" })
    .select("document_id, document_type, number, document_date, due_date, total:total_fc::text, balance:balance_fc::text, contact_id")
    .eq("contact_id", contactId)
    .eq("document_type", "invoice");
  const ids = (data ?? []).map((d) => d.document_id);
  const { data: docs } = ids.length
    ? await supabase.from("documents").select("id, withholding_total::text").in("id", ids)
    : { data: [] };
  const withholding = new Map((docs ?? []).map((d) => [d.id, d.withholding_total]));
  return (data ?? []).map((d) => ({ ...d, expected_withholding: withholding.get(d.document_id) ?? "0" }));
}

export type OpenInvoice = Awaited<ReturnType<typeof openInvoicesFor>>[number];
