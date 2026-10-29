import { z } from "zod";
import { isMoneyString } from "@/lib/money";
import { tinSchema } from "@/features/organizations/schemas";

const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .refine((v) => v === "" || z.email().safeParse(v).success, "Enter a valid email address");

export type ContactRole = "customer" | "vendor";

export const VAT_STATUSES = ["vat_registered", "non_vat", "exempt", "unknown"] as const;
export const VAT_STATUS_LABELS: Record<(typeof VAT_STATUSES)[number], string> = {
  vat_registered: "VAT-registered",
  non_vat: "Non-VAT",
  exempt: "VAT-exempt",
  unknown: "Unknown",
};

export const contactPersonSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(120),
  email: optionalEmail,
  phone: z.string().trim().max(40),
  position: z.string().trim().max(80),
  isPrimary: z.boolean(),
});

export const contactAddressSchema = z.object({
  kind: z.enum(["billing", "shipping"]),
  line1: z.string().trim().max(200),
  city: z.string().trim().max(100),
  province: z.string().trim().max(100),
  postalCode: z.string().trim().max(10),
  isDefault: z.boolean(),
});

export const contactSchema = z
  .object({
    displayName: z.string().trim().min(1, "Enter a display name").max(160),
    companyName: z.string().trim().max(200),
    entityType: z.enum(["individual", "corporation"]),
    isCustomer: z.boolean(),
    isVendor: z.boolean(),
    tin: tinSchema,
    tinBranchCode: z.string().trim().regex(/^(\d{3,5})?$/, "3 to 5 digits"),
    vatStatus: z.enum(VAT_STATUSES),
    // Empty means the organization's base currency.
    currencyCode: z.string().trim().regex(/^([A-Z]{3})?$/, "Choose a currency"),
    email: optionalEmail,
    phone: z.string().trim().max(40),
    website: z.string().trim().max(200),
    paymentTermsId: z.string(),
    creditLimit: z.string().trim().refine((v) => v === "" || isMoneyString(v, 2), "Enter an amount"),
    isWithholdingAgent: z.boolean(),
    sendReminders: z.boolean(),
    defaultSalesWithholdingCodeId: z.string(),
    defaultPurchaseWithholdingCodeId: z.string(),
    notes: z.string().trim().max(2000),
    persons: z.array(contactPersonSchema),
    addresses: z.array(contactAddressSchema),
  })
  .refine((v) => v.isCustomer || v.isVendor, { path: ["isCustomer"], message: "A contact is a customer, a vendor or both" });

export type ContactInput = z.input<typeof contactSchema>;
export type ContactValues = z.output<typeof contactSchema>;

export function toRpcContact(v: ContactValues) {
  return {
    contact: {
      display_name: v.displayName,
      company_name: v.companyName,
      entity_type: v.entityType,
      is_customer: v.isCustomer,
      is_vendor: v.isVendor,
      tin: v.tin,
      tin_branch_code: v.tinBranchCode,
      vat_status: v.vatStatus,
      currency_code: v.currencyCode,
      email: v.email,
      phone: v.phone,
      website: v.website,
      payment_terms_id: v.paymentTermsId,
      credit_limit: v.creditLimit.replace(/,/g, ""),
      is_withholding_agent: v.isWithholdingAgent,
      send_reminders: v.sendReminders,
      default_sales_withholding_code_id: v.isWithholdingAgent ? v.defaultSalesWithholdingCodeId : "",
      default_purchase_withholding_code_id: v.isVendor ? v.defaultPurchaseWithholdingCodeId : "",
      notes: v.notes,
      is_active: true,
    },
    persons: v.persons.map((p) => ({ name: p.name, email: p.email, phone: p.phone, position: p.position, is_primary: p.isPrimary })),
    addresses: v.addresses.map((a) => ({
      kind: a.kind,
      line1: a.line1,
      city: a.city,
      province: a.province,
      postal_code: a.postalCode,
      is_default: a.isDefault,
    })),
  };
}

export const emptyContact = (role: ContactRole = "customer"): ContactInput => ({
  displayName: "",
  companyName: "",
  entityType: "corporation",
  isCustomer: role === "customer",
  isVendor: role === "vendor",
  tin: "",
  tinBranchCode: "",
  vatStatus: "unknown",
  currencyCode: "",
  email: "",
  phone: "",
  website: "",
  paymentTermsId: "",
  creditLimit: "",
  isWithholdingAgent: false,
  sendReminders: true,
  defaultSalesWithholdingCodeId: "",
  defaultPurchaseWithholdingCodeId: "",
  notes: "",
  persons: [],
  addresses: [{ kind: "billing", line1: "", city: "", province: "", postalCode: "", isDefault: true }],
});

// CSV columns for import/export, in order.
export const CONTACT_CSV_COLUMNS = [
  "display_name", "company_name", "entity_type", "is_customer", "is_vendor", "tin", "tin_branch_code",
  "vat_status", "email", "phone", "billing_line1", "billing_city", "billing_province", "billing_postal_code",
  "is_withholding_agent",
] as const;

const yes = (v: string | undefined) => /^(1|true|yes|y)$/i.test((v ?? "").trim());

// One CSV row to form values; validation happens with contactSchema.
// Rows without is_customer / is_vendor take the list they are imported into.
export function contactFromCsv(row: Record<string, string>, role: ContactRole = "customer"): ContactInput {
  const base = emptyContact(role);
  const entity = (row.entity_type ?? "").trim().toLowerCase();
  const vat = (row.vat_status ?? "").trim().toLowerCase();
  return {
    ...base,
    displayName: row.display_name ?? "",
    companyName: row.company_name ?? "",
    entityType: entity === "individual" ? "individual" : "corporation",
    isCustomer: row.is_customer === undefined || row.is_customer === "" ? role === "customer" : yes(row.is_customer),
    isVendor: row.is_vendor === undefined || row.is_vendor === "" ? role === "vendor" : yes(row.is_vendor),
    tin: row.tin ?? "",
    tinBranchCode: row.tin_branch_code ?? "",
    vatStatus: (VAT_STATUSES as readonly string[]).includes(vat) ? (vat as ContactInput["vatStatus"]) : "unknown",
    email: row.email ?? "",
    phone: row.phone ?? "",
    isWithholdingAgent: yes(row.is_withholding_agent),
    addresses: [
      {
        kind: "billing",
        line1: row.billing_line1 ?? "",
        city: row.billing_city ?? "",
        province: row.billing_province ?? "",
        postalCode: row.billing_postal_code ?? "",
        isDefault: true,
      },
    ],
  };
}
