import type { Enums } from "@/lib/db.types";

type DocumentType = Enums<"document_type">;

// Where each document type lives in the app, relative to /o/[orgSlug].
const SEGMENTS: Partial<Record<DocumentType, string>> = {
  quote: "sales/quotes",
  sales_order: "sales/sales-orders",
  invoice: "sales/invoices",
  sales_receipt: "sales/receipts",
  credit_note: "sales/credit-notes",
  customer_payment: "sales/payments",
  customer_refund: "sales/payments",
  purchase_order: "purchases/purchase-orders",
  bill: "purchases/bills",
  expense: "purchases/expenses",
  vendor_credit: "purchases/vendor-credits",
  vendor_payment: "purchases/payments",
  vendor_refund: "purchases/payments",
  journal: "accountant/journals",
  opening_balance: "accountant/opening-balances",
  transfer: "banking/transfers",
  inventory_adjustment: "inventory/adjustments",
  transfer_order: "inventory/transfers",
  assembly_order: "inventory/production",
};

export const DOCUMENT_TYPE_LABELS: Partial<Record<DocumentType, string>> = {
  quote: "Quote",
  sales_order: "Sales order",
  invoice: "Invoice",
  sales_receipt: "Sales receipt",
  credit_note: "Credit note",
  customer_payment: "Payment",
  customer_refund: "Refund",
  purchase_order: "Purchase order",
  bill: "Bill",
  expense: "Expense",
  vendor_credit: "Vendor credit",
  vendor_payment: "Payment",
  vendor_refund: "Refund",
  journal: "Journal",
  opening_balance: "Opening balance",
  transfer: "Transfer",
  inventory_adjustment: "Inventory adjustment",
  transfer_order: "Transfer order",
  assembly_order: "Production order",
};

export function documentHref(orgSlug: string, type: DocumentType, id: string) {
  const segment = SEGMENTS[type];
  if (!segment) return `/o/${orgSlug}/dashboard`;
  return type === "opening_balance" ? `/o/${orgSlug}/${segment}` : `/o/${orgSlug}/${segment}/${id}`;
}

export function isPurchaseType(type: DocumentType) {
  return ["purchase_order", "bill", "expense", "vendor_credit", "vendor_payment", "vendor_refund"].includes(type);
}
