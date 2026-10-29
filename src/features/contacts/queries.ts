import "server-only";
import { createClient } from "@/lib/supabase/server";
import { toDecimal, type Decimal } from "@/lib/money";
import type { ContactRole } from "./schemas";

export async function listContacts(organizationId: string, options: { q?: string; archived?: boolean; role?: ContactRole } = {}) {
  const supabase = await createClient();
  let query = supabase
    .from("contacts")
    .select("id, display_name, company_name, email, phone, tin, vat_status, is_customer, is_vendor, is_active, is_withholding_agent")
    .eq("organization_id", organizationId)
    .eq(options.role === "vendor" ? "is_vendor" : "is_customer", true)
    .eq("is_active", !options.archived)
    .order("display_name")
    .limit(500);
  if (options.q) query = query.ilike("display_name", `%${options.q.replace(/[%_]/g, "")}%`);
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

// Open receivable per customer (net of unapplied credits), from the ledger.
export async function receivablesByCustomer(organizationId: string): Promise<Map<string, Decimal>> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("ar_aging", { p_organization_id: organizationId }).select("contact_id, balance::text");
  const totals = new Map<string, Decimal>();
  for (const row of data ?? []) {
    totals.set(row.contact_id, (totals.get(row.contact_id) ?? toDecimal(0)).plus(toDecimal(row.balance)));
  }
  return totals;
}

// What we owe each vendor (net of vendor credits and prepayments), from the ledger.
export async function payablesByVendor(organizationId: string): Promise<Map<string, Decimal>> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("ap_aging", { p_organization_id: organizationId }).select("contact_id, balance::text");
  const totals = new Map<string, Decimal>();
  for (const row of data ?? []) {
    totals.set(row.contact_id, (totals.get(row.contact_id) ?? toDecimal(0)).plus(toDecimal(row.balance)));
  }
  return totals;
}

export async function getContact(organizationId: string, contactId: string) {
  const supabase = await createClient();
  const [{ data: contact }, { data: persons }, { data: addresses }] = await Promise.all([
    supabase.from("contacts").select("id, display_name, company_name, entity_type, is_customer, is_vendor, tin, tin_branch_code, vat_status, email, phone, website, payment_terms_id, credit_limit::text, is_withholding_agent, default_sales_withholding_code_id, default_purchase_withholding_code_id, notes, is_active, currency_code, send_reminders").eq("organization_id", organizationId).eq("id", contactId).maybeSingle(),
    supabase.from("contact_persons").select("*").eq("contact_id", contactId).order("is_primary", { ascending: false }),
    supabase.from("contact_addresses").select("*").eq("contact_id", contactId).order("kind").order("is_default", { ascending: false }),
  ]);
  if (!contact) return null;
  return { contact, persons: persons ?? [], addresses: addresses ?? [] };
}
