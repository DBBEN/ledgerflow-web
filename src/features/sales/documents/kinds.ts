import type { Enums } from "@/lib/db.types";

// Route segment (/sales/[kind]) → document type. Quotes, sales orders, invoices, sales receipts
// and credit notes share one form, one list and one detail page.
export const SALES_KINDS = {
  quotes: { type: "quote", label: "Quote", plural: "Quotes", segment: "quotes" },
  "sales-orders": { type: "sales_order", label: "Sales order", plural: "Sales orders", segment: "sales-orders" },
  invoices: { type: "invoice", label: "Invoice", plural: "Invoices", segment: "invoices" },
  receipts: { type: "sales_receipt", label: "Sales receipt", plural: "Sales receipts", segment: "receipts" },
  "credit-notes": { type: "credit_note", label: "Credit note", plural: "Credit notes", segment: "credit-notes" },
} as const satisfies Record<string, { type: Enums<"document_type">; label: string; plural: string; segment: string }>;

export type SalesKindKey = keyof typeof SALES_KINDS;
export type SalesKind = (typeof SALES_KINDS)[SalesKindKey];

export function salesKind(segment: string): SalesKind | null {
  return segment in SALES_KINDS ? SALES_KINDS[segment as SalesKindKey] : null;
}

export function segmentFor(type: Enums<"document_type">): string {
  switch (type) {
    case "quote": return "quotes";
    case "sales_order": return "sales-orders";
    case "invoice": return "invoices";
    case "sales_receipt": return "receipts";
    case "credit_note": return "credit-notes";
    case "customer_payment": return "payments";
    case "customer_refund": return "payments";
    default: return "invoices";
  }
}
