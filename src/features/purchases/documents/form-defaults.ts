import { toDecimal } from "@/lib/money";
import { trimRate } from "@/features/currencies/rates";
import { decimalForInput, percentForInput } from "@/features/sales/documents/form-defaults";
import { emptySalesLine } from "@/features/sales/documents/schemas";
import type { PurchaseLookups } from "../lookups";
import type { PurchaseDocumentType } from "../kinds";
import type { PurchaseDocumentDetail } from "./queries";
import type { PurchaseDocumentInput, PurchaseLineInput } from "./schemas";

type Vendor = PurchaseLookups["vendors"][number] | undefined;

export function purchaseLineDefaults(type: PurchaseDocumentType, lookups: PurchaseLookups, isVat: boolean, vendor: Vendor): PurchaseLineInput {
  return {
    ...emptySalesLine(),
    accountId: lookups.defaultExpenseAccountId ?? "",
    taxCodeId: isVat ? (lookups.vatCodes.find((c) => c.vat_treatment === "vatable")?.id ?? "") : "",
    withholdingCodeId: lookups.withholdingEnabled && type !== "vendor_credit" ? (vendor?.default_purchase_withholding_code_id ?? "") : "",
  };
}

export function linesFromDetail(lines: PurchaseDocumentDetail["lines"], keepWithholding = true): PurchaseLineInput[] {
  return lines.map((l) => ({
    itemId: l.item_id ?? "",
    description: l.description ?? "",
    quantity: decimalForInput(l.quantity ?? "1"),
    unitPrice: decimalForInput(l.unit_price ?? "0"),
    discountPercent: percentForInput(l.discount_rate),
    accountId: l.account_id ?? "",
    taxCodeId: l.tax_code_id ?? "",
    withholdingCodeId: keepWithholding ? (l.withholding_code_id ?? "") : "",
  }));
}

export function toPurchaseFormValues(detail: PurchaseDocumentDetail): PurchaseDocumentInput {
  const { doc, lines } = detail;
  return {
    documentType: doc.document_type as PurchaseDocumentType,
    contactId: doc.contact_id ?? "",
    documentDate: doc.document_date,
    dueDate: doc.due_date ?? "",
    paymentTermsId: doc.payment_terms_id ?? "",
    reference: doc.reference ?? "",
    notes: doc.notes ?? "",
    pricesIncludeTax: doc.prices_include_tax,
    isOpening: doc.is_opening,
    cashAccountId: doc.cash_account_id ?? "",
    paymentMethod: doc.payment_method ?? "",
    creditForBillId: "",
    exchangeRate: toDecimal(doc.exchange_rate).equals(1) ? "" : trimRate(doc.exchange_rate),
    warehouseId: lines.find((l) => l.warehouse_id)?.warehouse_id ?? "",
    lines: linesFromDetail(lines),
  };
}
