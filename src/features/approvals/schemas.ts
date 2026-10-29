import { z } from "zod";
import { isMoneyString, toDecimal } from "@/lib/money";

// Document types an organization can require approval for, as the database accepts them.
export const APPROVAL_TYPES = [
  { type: "invoice", label: "Invoices" },
  { type: "sales_receipt", label: "Sales receipts" },
  { type: "credit_note", label: "Credit notes" },
  { type: "bill", label: "Bills" },
  { type: "expense", label: "Expenses" },
  { type: "vendor_credit", label: "Vendor credits" },
] as const;

export type ApprovalType = (typeof APPROVAL_TYPES)[number]["type"];

export const approvalSettingsSchema = z.object({
  enabled: z.boolean(),
  documentTypes: z.array(z.enum(APPROVAL_TYPES.map((t) => t.type) as [ApprovalType, ...ApprovalType[]])),
  minAmount: z.string().trim().refine((v) => v === "" || (isMoneyString(v, 2) && !toDecimal(v).isNegative()), "Enter an amount or leave it empty"),
});

export type ApprovalSettingsInput = z.input<typeof approvalSettingsSchema>;

export function toStoredSettings(v: z.output<typeof approvalSettingsSchema>) {
  return {
    enabled: v.enabled,
    document_types: v.documentTypes,
    min_amount: v.minAmount === "" ? null : Number(toDecimal(v.minAmount).toFixed(2)),
  };
}

export function fromStoredSettings(raw: unknown): ApprovalSettingsInput {
  const s = (raw ?? {}) as { enabled?: boolean; document_types?: string[]; min_amount?: number | null };
  return {
    enabled: s.enabled ?? false,
    documentTypes: (s.document_types ?? []).filter((t): t is ApprovalType => APPROVAL_TYPES.some((a) => a.type === t)),
    minAmount: s.min_amount === null || s.min_amount === undefined ? "" : String(s.min_amount),
  };
}
