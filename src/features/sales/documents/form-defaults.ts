import { toDecimal } from "@/lib/money";
import { trimRate } from "@/features/currencies/rates";
import type { Enums } from "@/lib/db.types";
import type { SalesLookups } from "../lookups";
import type { SalesDocumentDetail } from "./queries";
import type { SalesDocumentInput, SalesLineInput } from "./schemas";

// "1500.0000" → "1500", "12.5000" → "12.5" for form inputs.
export function decimalForInput(value: string | null | undefined) {
  if (value === null || value === undefined || value === "") return "";
  return toDecimal(value).toString();
}

// Stored fraction "0.125000" → "12.5" percent; zero → "".
export function percentForInput(fraction: string | null | undefined) {
  if (!fraction || toDecimal(fraction).isZero()) return "";
  return toDecimal(fraction).times(100).toString();
}

type Customer = SalesLookups["customers"][number] | undefined;

export function lineDefaults(type: Enums<"document_type">, lookups: SalesLookups, isVat: boolean, customer: Customer): Partial<SalesLineInput> {
  const account = type === "credit_note" ? (lookups.salesReturnsAccountId ?? lookups.defaultSalesAccountId) : lookups.defaultSalesAccountId;
  return {
    accountId: account ?? "",
    taxCodeId: isVat ? (lookups.vatCodes.find((c) => c.vat_treatment === "vatable")?.id ?? "") : "",
    withholdingCodeId:
      lookups.withholdingEnabled && type !== "credit_note" && customer?.is_withholding_agent
        ? (customer.default_sales_withholding_code_id ?? "")
        : "",
  };
}

export function toFormValues(detail: SalesDocumentDetail, creditForInvoiceId = ""): SalesDocumentInput {
  const { doc, lines } = detail;
  return {
    contactId: doc.contact_id ?? "",
    documentDate: doc.document_date,
    dueDate: doc.due_date ?? "",
    expiryDate: doc.expiry_date ?? "",
    paymentTermsId: doc.payment_terms_id ?? "",
    reference: doc.reference ?? "",
    notes: doc.notes ?? "",
    termsText: doc.terms_text ?? "",
    pricesIncludeTax: doc.prices_include_tax,
    isOpening: doc.is_opening,
    creditForInvoiceId,
    cashAccountId: doc.cash_account_id ?? "",
    paymentMethod: doc.payment_method ?? "",
    exchangeRate: toDecimal(doc.exchange_rate).equals(1) ? "" : trimRate(doc.exchange_rate),
    warehouseId: lines.find((l) => l.warehouse_id)?.warehouse_id ?? "",
    lines: lines.map((l) => ({
      itemId: l.item_id ?? "",
      description: l.description ?? "",
      quantity: decimalForInput(l.quantity ?? "1"),
      unitPrice: decimalForInput(l.unit_price ?? "0"),
      discountPercent: percentForInput(l.discount_rate),
      accountId: l.account_id ?? "",
      taxCodeId: l.tax_code_id ?? "",
      withholdingCodeId: l.withholding_code_id ?? "",
    })),
  };
}
