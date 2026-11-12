import { z } from "zod";
import { isMoneyString } from "@/lib/money";
import type { TaxInput, VatTreatment } from "@/lib/tax/calculate";
import { discountRate, exchangeRateSchema, salesLineSchema, type SalesLineInput } from "@/features/sales/documents/schemas";

// Purchase lines have the same shape as sales lines (item, description, qty, rate, discount,
// account, VAT code, withholding code).
export const purchaseLineSchema = salesLineSchema;
export type PurchaseLineInput = SalesLineInput;

export const purchaseDocumentSchema = z
  .object({
    documentType: z.enum(["purchase_order", "bill", "expense", "vendor_credit"]),
    contactId: z.string(),
    documentDate: z.iso.date("Choose a date"),
    dueDate: z.union([z.iso.date(), z.literal("")]),
    paymentTermsId: z.string(),
    reference: z.string().trim().max(100),
    notes: z.string().trim().max(2000),
    pricesIncludeTax: z.boolean(),
    isOpening: z.boolean(),
    cashAccountId: z.string(),
    paymentMethod: z.string().trim().max(60),
    creditForBillId: z.string(),
    exchangeRate: exchangeRateSchema,
    // Tracked items arrive in this warehouse (empty: the default warehouse).
    warehouseId: z.string().default(""),
    lines: z.array(purchaseLineSchema).min(1, "Add at least one line"),
  })
  .superRefine((v, ctx) => {
    if (v.documentType !== "expense" && !v.contactId) ctx.addIssue({ code: "custom", path: ["contactId"], message: "Choose a vendor" });
    if (v.documentType === "expense" && !v.cashAccountId) ctx.addIssue({ code: "custom", path: ["cashAccountId"], message: "Choose where it was paid from" });
    if (v.documentType === "expense" && !v.contactId && v.lines.some((l) => l.withholdingCodeId)) {
      ctx.addIssue({ code: "custom", path: ["contactId"], message: "Choose the vendor the tax is withheld from" });
    }
  });

export type PurchaseDocumentInput = z.input<typeof purchaseDocumentSchema>;
export type PurchaseDocumentValues = z.output<typeof purchaseDocumentSchema>;

const clean = (v: string) => v.replace(/,/g, "");

export function toRpcPurchaseDocument(v: PurchaseDocumentValues) {
  return {
    header: {
      contact_id: v.contactId,
      document_date: v.documentDate,
      due_date: v.dueDate,
      payment_terms_id: v.paymentTermsId,
      reference: v.reference,
      notes: v.notes,
      prices_include_tax: v.pricesIncludeTax,
      is_opening: v.isOpening,
      cash_account_id: v.cashAccountId,
      payment_method: v.paymentMethod,
      exchange_rate: v.exchangeRate.replace(/,/g, ""),
      credit_for_bill_id: v.creditForBillId,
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

// How the supplier's VAT status changes the calculation (mirrors private.calculate_document):
// a VAT organization claims no input VAT from a non-VAT or exempt supplier; a non-VAT
// organization's withholding base excludes a VAT supplier's VAT.
export function supplierTreatment(isVat: boolean, vendorVatStatus: string | null | undefined) {
  const nonVatSupplier = isVat && (vendorVatStatus === "non_vat" || vendorVatStatus === "exempt");
  const vatSupplierToNonVat = !isVat && vendorVatStatus === "vat_registered";
  return { nonVatSupplier, vatSupplierToNonVat };
}

// Builds the tax engine input for the live preview (same contract as the database).
export function previewPurchaseInput(
  lines: PurchaseLineInput[],
  ctx: {
    isVat: boolean;
    vendorVatStatus: string | null | undefined;
    supplierVatRate: string | null;
    pricesIncludeTax: boolean;
    isOpening: boolean;
    vatCodes: { id: string; rate: string | null; vat_treatment: VatTreatment | null }[];
    withholdingCodes: { id: string; rate: string | null }[];
  },
): TaxInput {
  const vat = new Map(ctx.vatCodes.map((c) => [c.id, c]));
  const wht = new Map(ctx.withholdingCodes.map((c) => [c.id, c]));
  const { nonVatSupplier, vatSupplierToNonVat } = supplierTreatment(ctx.isVat, ctx.vendorVatStatus);
  const claimsVat = ctx.isVat && !nonVatSupplier && !ctx.isOpening;
  const safe = (v: string, fallback: string) => (isMoneyString(v || fallback, 6) ? clean(v || fallback) : fallback);
  return {
    prices_include_tax: claimsVat && ctx.pricesIncludeTax,
    minor_units: 2,
    percentage_tax_rate: null,
    supplier_vat_rate: vatSupplierToNonVat && !ctx.isOpening ? ctx.supplierVatRate : null,
    lines: lines.map((l) => {
      const code = claimsVat ? vat.get(l.taxCodeId) : undefined;
      return {
        quantity: safe(l.quantity, "0"),
        unit_price: safe(l.unitPrice, "0"),
        discount_rate: isMoneyString(l.discountPercent || "0", 4) ? discountRate(l.discountPercent) : "0",
        vat_treatment: nonVatSupplier ? "non_vat_supplier" : (code?.vat_treatment ?? "none"),
        tax_rate: code?.rate ?? "0",
        withholding_rate: !ctx.isOpening && l.withholdingCodeId ? (wht.get(l.withholdingCodeId)?.rate ?? null) : null,
      };
    }),
  };
}
