import { z } from "zod";
import { isMoneyString, toDecimal } from "@/lib/money";
import type { TaxInput, VatTreatment } from "@/lib/tax/calculate";

export const exchangeRateSchema = z
  .string()
  .trim()
  .refine((v) => v === "" || (isMoneyString(v, 10) && toDecimal(v).gt(0)), "Enter a rate above zero");

const decimalString = (scale: number, message: string) =>
  z.string().trim().refine((v) => isMoneyString(v, scale) && !toDecimal(v).isNegative(), message);

export const salesLineSchema = z
  .object({
    itemId: z.string(),
    description: z.string().trim().max(2000),
    quantity: decimalString(6, "Enter a quantity").refine((v) => toDecimal(v).gt(0), "Quantity must be more than zero"),
    unitPrice: decimalString(4, "Enter a rate"),
    discountPercent: z
      .string()
      .trim()
      .refine((v) => v === "" || (isMoneyString(v, 4) && toDecimal(v).gte(0) && toDecimal(v).lt(100)), "0 to 99.99"),
    accountId: z.string(),
    taxCodeId: z.string(),
    withholdingCodeId: z.string(),
  })
  .refine((l) => l.itemId || l.description, { path: ["description"], message: "Choose an item or enter a description" });

export type SalesLineInput = z.input<typeof salesLineSchema>;

export const salesDocumentSchema = z.object({
  contactId: z.string(),
  documentDate: z.iso.date("Choose a date"),
  dueDate: z.union([z.iso.date(), z.literal("")]),
  expiryDate: z.union([z.iso.date(), z.literal("")]),
  paymentTermsId: z.string(),
  reference: z.string().trim().max(100),
  notes: z.string().trim().max(2000),
  termsText: z.string().trim().max(2000),
  pricesIncludeTax: z.boolean(),
  isOpening: z.boolean(),
  creditForInvoiceId: z.string(),
  // Sales receipts: the account the money was received into, and how it was paid.
  cashAccountId: z.string(),
  paymentMethod: z.string().trim().max(60),
  // Foreign-currency customers: base currency per 1 unit; empty uses the rate recorded for the date.
  exchangeRate: exchangeRateSchema,
  // Tracked items leave from this warehouse (empty: the default warehouse).
  warehouseId: z.string().default(""),
  lines: z.array(salesLineSchema).min(1, "Add at least one line"),
});

// A sales receipt may be for a walk-in customer but needs the account it was paid into; every
// other document needs a customer.
export function salesDocumentSchemaFor(type: string) {
  return salesDocumentSchema.superRefine((v, ctx) => {
    if (type !== "sales_receipt" && !v.contactId) ctx.addIssue({ code: "custom", path: ["contactId"], message: "Choose a customer" });
    if (type === "sales_receipt" && !v.cashAccountId) ctx.addIssue({ code: "custom", path: ["cashAccountId"], message: "Choose where the money went" });
  });
}

export type SalesDocumentInput = z.input<typeof salesDocumentSchema>;
export type SalesDocumentValues = z.output<typeof salesDocumentSchema>;

export const emptySalesLine = (): SalesLineInput => ({
  itemId: "", description: "", quantity: "1", unitPrice: "", discountPercent: "", accountId: "", taxCodeId: "", withholdingCodeId: "",
});

const clean = (v: string) => v.replace(/,/g, "");

// Discount typed as a percentage ("10") → fraction ("0.1") without floats.
export function discountRate(percent: string) {
  return percent.trim() === "" ? "0" : toDecimal(percent).div(100).toString();
}

export function toRpcSalesDocument(v: SalesDocumentValues) {
  return {
    header: {
      contact_id: v.contactId,
      document_date: v.documentDate,
      due_date: v.dueDate,
      expiry_date: v.expiryDate,
      payment_terms_id: v.paymentTermsId,
      reference: v.reference,
      notes: v.notes,
      terms_text: v.termsText,
      prices_include_tax: v.pricesIncludeTax,
      is_opening: v.isOpening,
      credit_for_invoice_id: v.creditForInvoiceId,
      cash_account_id: v.cashAccountId,
      payment_method: v.paymentMethod,
      exchange_rate: v.exchangeRate.replace(/,/g, ""),
    },
    lines: v.lines.map((l) => ({
      item_id: l.itemId || null,
      description: l.description || null,
      quantity: clean(l.quantity),
      unit_price: clean(l.unitPrice),
      discount_rate: discountRate(l.discountPercent),
      account_id: l.accountId || null,
      tax_code_id: l.taxCodeId || null,
      withholding_code_id: l.withholdingCodeId || null,
      warehouse_id: v.warehouseId || null,
    })),
  };
}

// Builds the tax engine input for the live preview (same contract as the database).
export function previewInput(
  lines: SalesLineInput[],
  ctx: {
    isVat: boolean;
    pricesIncludeTax: boolean;
    percentageTaxRate: string | null;
    isOpening: boolean;
    vatCodes: { id: string; rate: string | null; vat_treatment: VatTreatment | null }[];
    withholdingCodes: { id: string; rate: string | null }[];
  },
): TaxInput {
  const vat = new Map(ctx.vatCodes.map((c) => [c.id, c]));
  const wht = new Map(ctx.withholdingCodes.map((c) => [c.id, c]));
  const safe = (v: string, fallback: string) => (isMoneyString(v || fallback, 6) ? clean(v || fallback) : fallback);
  return {
    prices_include_tax: ctx.isVat && ctx.pricesIncludeTax && !ctx.isOpening,
    minor_units: 2,
    percentage_tax_rate: ctx.isOpening ? null : ctx.percentageTaxRate,
    lines: lines.map((l) => {
      const code = ctx.isVat && !ctx.isOpening ? vat.get(l.taxCodeId) : undefined;
      return {
        quantity: safe(l.quantity, "0"),
        unit_price: safe(l.unitPrice, "0"),
        discount_rate: isMoneyString(l.discountPercent || "0", 4) ? discountRate(l.discountPercent) : "0",
        vat_treatment: code?.vat_treatment ?? "none",
        tax_rate: code?.rate ?? "0",
        withholding_rate: !ctx.isOpening && l.withholdingCodeId ? (wht.get(l.withholdingCodeId)?.rate ?? null) : null,
      };
    }),
  };
}
