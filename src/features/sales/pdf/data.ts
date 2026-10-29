import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db.types";
import { createClient } from "@/lib/supabase/server";
import { getSalesDocument } from "../documents/queries";

const DEFAULT_TITLES: Record<string, string> = {
  invoice: "SALES INVOICE",
  quote: "QUOTATION",
  sales_order: "SALES ORDER",
  credit_note: "CREDIT MEMO",
  purchase_order: "PURCHASE ORDER",
};

function fill(template: string, values: Record<string, string>) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");
}

// Everything a printed document needs: the document, the seller's registration in effect on
// its date, and wording resolved from reference data (ADR-0011) plus profile overrides.
export async function loadPdfData(organizationId: string, documentId: string, client?: SupabaseClient<Database>) {
  const supabase = client ?? (await createClient());
  const detail = await getSalesDocument(organizationId, documentId, supabase);
  if (!detail) return null;

  const [{ data: org }, { data: profile }] = await Promise.all([
    supabase.from("organizations").select("name, country_code, base_currency").eq("id", organizationId).single(),
    detail.doc.tax_profile_id
      ? supabase
          .from("tax_profiles")
          .select("registered_name, business_style, registered_address, tin, branch_code, registration_type, vat_rate::text, cas_permit_no, invoice_wording_overrides")
          .eq("id", detail.doc.tax_profile_id)
          .single()
      : supabase.rpc("tax_profile_on", { p_organization_id: organizationId, p_date: detail.doc.document_date }).select("registered_name, business_style, registered_address, tin, branch_code, registration_type, vat_rate::text, cas_permit_no, invoice_wording_overrides").single(),
  ]);

  const registration = profile?.registration_type ?? "non_vat";
  const { data: templates } = await supabase
    .from("document_wording_templates")
    .select("placement, content")
    .eq("country_code", org?.country_code ?? "PH")
    .eq("registration_type", registration)
    .eq("document_type", "invoice");

  const values = { tin: profile?.tin ?? "", branch_code: profile?.branch_code ?? "000" };
  const overrides = (profile?.invoice_wording_overrides ?? {}) as Record<string, string>;
  const byPlacement = Object.fromEntries((templates ?? []).map((t) => [t.placement, t.content]));
  // A sales receipt prints as an invoice (wording from reference data) marked paid ⚠️ Q28.
  const docType = detail.doc.document_type;
  const asInvoice = docType === "invoice" || docType === "sales_receipt";

  return {
    ...detail,
    seller: {
      name: profile?.registered_name ?? org?.name ?? "",
      businessStyle: profile?.business_style ?? null,
      address: profile?.registered_address ?? {},
      casPermitNo: profile?.cas_permit_no ?? null,
      isVat: registration === "vat_registered",
      vatRate: profile?.vat_rate ?? null,
    },
    wording: {
      title: asInvoice ? fill(overrides.title ?? byPlacement.title ?? DEFAULT_TITLES.invoice, values) : DEFAULT_TITLES[docType] ?? docType,
      header: fill(overrides.header ?? byPlacement.header ?? "TIN: {{tin}}-{{branch_code}}", values),
      footer: asInvoice ? fill(overrides.footer ?? byPlacement.footer ?? "", values) : "",
    },
    // Amounts print in the document's currency; a foreign one also shows the base total.
    currency: detail.doc.currency_code,
    baseCurrency: org?.base_currency ?? "PHP",
  };
}

export type PdfData = NonNullable<Awaited<ReturnType<typeof loadPdfData>>>;
