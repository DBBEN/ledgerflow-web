import type { getContact } from "./queries";
import type { ContactInput } from "./schemas";

// A saved contact as form values (shared by the customer and vendor edit pages).
export function toContactFormValues({ contact: c, persons, addresses }: NonNullable<Awaited<ReturnType<typeof getContact>>>): ContactInput {
  return {
    displayName: c.display_name,
    companyName: c.company_name ?? "",
    entityType: c.entity_type === "individual" ? "individual" : "corporation",
    isCustomer: c.is_customer,
    isVendor: c.is_vendor,
    tin: c.tin ?? "",
    tinBranchCode: c.tin_branch_code ?? "",
    vatStatus: (["vat_registered", "non_vat", "exempt"] as const).find((s) => s === c.vat_status) ?? "unknown",
    currencyCode: c.currency_code,
    email: c.email ?? "",
    phone: c.phone ?? "",
    website: c.website ?? "",
    paymentTermsId: c.payment_terms_id ?? "",
    creditLimit: c.credit_limit ?? "",
    isWithholdingAgent: c.is_withholding_agent,
    sendReminders: c.send_reminders,
    defaultSalesWithholdingCodeId: c.default_sales_withholding_code_id ?? "",
    defaultPurchaseWithholdingCodeId: c.default_purchase_withholding_code_id ?? "",
    notes: c.notes ?? "",
    persons: persons.map((p) => ({ name: p.name, email: p.email ?? "", phone: p.phone ?? "", position: p.position ?? "", isPrimary: p.is_primary })),
    addresses: addresses.map((a) => ({
      kind: a.kind === "shipping" ? "shipping" : "billing",
      line1: a.line1,
      city: a.city,
      province: a.province,
      postalCode: a.postal_code,
      isDefault: a.is_default,
    })),
  };
}
