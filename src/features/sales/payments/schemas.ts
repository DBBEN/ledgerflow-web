import { z } from "zod";
import { isMoneyString, sum, toDecimal } from "@/lib/money";
import { exchangeRateSchema } from "../documents/schemas";

const amount = z
  .string()
  .trim()
  .refine((v) => v === "" || (isMoneyString(v, 2) && !toDecimal(v).isNegative()), "Enter an amount like 1,250.00");

export const paymentAllocationSchema = z
  .object({
    targetDocumentId: z.string(),
    amount,
    withholdingAmount: amount,
    withholdingCodeId: z.string(),
  })
  .superRefine((a, ctx) => {
    if (toDecimal(a.withholdingAmount || "0").gt(toDecimal(a.amount || "0"))) {
      ctx.addIssue({ code: "custom", path: ["withholdingAmount"], message: "More than the amount applied" });
    }
    if (!toDecimal(a.withholdingAmount || "0").isZero() && !a.withholdingCodeId) {
      ctx.addIssue({ code: "custom", path: ["withholdingCodeId"], message: "Choose the ATC" });
    }
  });

export const paymentSchema = z
  .object({
    contactId: z.string().min(1, "Choose a customer"),
    documentDate: z.iso.date("Choose a date"),
    cashAccountId: z.string().min(1, "Choose where the money went"),
    amount,
    reference: z.string().trim().max(100),
    paymentMethod: z.string().trim().max(60),
    notes: z.string().trim().max(1000),
    // Foreign-currency contacts: base currency per 1 unit on the payment date; empty uses the recorded rate.
    exchangeRate: exchangeRateSchema,
    allocations: z.array(paymentAllocationSchema),
  })
  .superRefine((p, ctx) => {
    const { cashApplied, withheld } = paymentTotals(p.allocations);
    if (cashApplied.gt(toDecimal(p.amount || "0"))) {
      ctx.addIssue({ code: "custom", path: ["amount"], message: "Less than the cash applied to invoices" });
    }
    if (toDecimal(p.amount || "0").plus(withheld).isZero()) {
      ctx.addIssue({ code: "custom", path: ["amount"], message: "Enter the amount received" });
    }
  });

export type PaymentInput = z.input<typeof paymentSchema>;
export type PaymentValues = z.output<typeof paymentSchema>;
export type PaymentAllocationInput = z.input<typeof paymentAllocationSchema>;

// Cash applied = amount settled minus tax withheld (the customer pays the rest to the BIR).
export function paymentTotals(allocations: { amount: string; withholdingAmount: string }[]) {
  const applied = sum(allocations.map((a) => a.amount || "0"));
  const withheld = sum(allocations.map((a) => a.withholdingAmount || "0"));
  return { applied, withheld, cashApplied: applied.minus(withheld) };
}

const clean = (v: string) => (v || "0").replace(/,/g, "");

export function toRpcPayment(v: PaymentValues) {
  return {
    header: {
      contact_id: v.contactId,
      document_date: v.documentDate,
      cash_account_id: v.cashAccountId,
      amount: clean(v.amount),
      reference: v.reference,
      payment_method: v.paymentMethod,
      notes: v.notes,
      exchange_rate: v.exchangeRate.replace(/,/g, ""),
    },
    allocations: v.allocations
      .filter((a) => !toDecimal(a.amount || "0").isZero())
      .map((a) => ({
        target_document_id: a.targetDocumentId,
        amount: clean(a.amount),
        withholding_amount: clean(a.withholdingAmount),
        withholding_code_id: a.withholdingCodeId || null,
      })),
  };
}

export const PAYMENT_METHODS = ["Cash", "Bank transfer", "Check", "GCash", "Maya", "Credit card", "Online banking"] as const;
