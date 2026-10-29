import { z } from "zod";
import { isMoneyString, toDecimal } from "@/lib/money";
import { paymentAllocationSchema, paymentTotals } from "@/features/sales/payments/schemas";
import { exchangeRateSchema } from "@/features/sales/documents/schemas";

const amount = z
  .string()
  .trim()
  .refine((v) => v === "" || (isMoneyString(v, 2) && !toDecimal(v).isNegative()), "Enter an amount like 1,250.00");

// Same allocation shape as customer payments: amount settled per bill, EWT withheld now.
export const vendorPaymentSchema = z
  .object({
    contactId: z.string().min(1, "Choose a vendor"),
    documentDate: z.iso.date("Choose a date"),
    cashAccountId: z.string().min(1, "Choose where the money came from"),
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
      ctx.addIssue({ code: "custom", path: ["amount"], message: "Less than the cash applied to bills" });
    }
    if (toDecimal(p.amount || "0").plus(withheld).isZero()) {
      ctx.addIssue({ code: "custom", path: ["amount"], message: "Enter the amount paid" });
    }
  });

export type VendorPaymentInput = z.input<typeof vendorPaymentSchema>;
export type VendorPaymentValues = z.output<typeof vendorPaymentSchema>;

const clean = (v: string) => (v || "0").replace(/,/g, "");

export function toRpcVendorPayment(v: VendorPaymentValues) {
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
