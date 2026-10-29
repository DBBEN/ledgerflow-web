import type { Enums } from "@/lib/db.types";

// Route segment (/purchases/[kind]) → document type. Purchase orders, bills, expenses and vendor
// credits share one form, one list and one detail page.
export const PURCHASE_KINDS = {
  "purchase-orders": { type: "purchase_order", label: "Purchase order", plural: "Purchase orders", segment: "purchase-orders" },
  bills: { type: "bill", label: "Bill", plural: "Bills", segment: "bills" },
  expenses: { type: "expense", label: "Expense", plural: "Expenses", segment: "expenses" },
  "vendor-credits": { type: "vendor_credit", label: "Vendor credit", plural: "Vendor credits", segment: "vendor-credits" },
} as const satisfies Record<string, { type: Enums<"document_type">; label: string; plural: string; segment: string }>;

export type PurchaseKindKey = keyof typeof PURCHASE_KINDS;
export type PurchaseKind = (typeof PURCHASE_KINDS)[PurchaseKindKey];
export type PurchaseDocumentType = PurchaseKind["type"];

export function purchaseKind(segment: string): PurchaseKind | null {
  return segment in PURCHASE_KINDS ? PURCHASE_KINDS[segment as PurchaseKindKey] : null;
}
