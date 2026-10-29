import { describe, expect, it } from "vitest";
import { paymentSchema, paymentTotals, toRpcPayment } from "./schemas";

const base = {
  contactId: "c", documentDate: "2026-02-10", cashAccountId: "bank", reference: "", paymentMethod: "", notes: "", exchangeRate: "",
};

describe("payment schema", () => {
  it("accepts a payment settling an invoice with withholding", () => {
    const v = paymentSchema.parse({
      ...base,
      amount: "11,000",
      allocations: [{ targetDocumentId: "i1", amount: "11,200", withholdingAmount: "200", withholdingCodeId: "wc160" }],
    });
    expect(toRpcPayment(v)).toEqual({
      header: { ...{ contact_id: "c", document_date: "2026-02-10", cash_account_id: "bank" }, amount: "11000", reference: "", payment_method: "", notes: "", exchange_rate: "" },
      allocations: [{ target_document_id: "i1", amount: "11200", withholding_amount: "200", withholding_code_id: "wc160" }],
    });
  });

  it("rejects applying more cash than received", () => {
    expect(
      paymentSchema.safeParse({ ...base, amount: "100", allocations: [{ targetDocumentId: "i1", amount: "150", withholdingAmount: "", withholdingCodeId: "" }] }).success,
    ).toBe(false);
  });

  it("requires an ATC when tax is withheld", () => {
    expect(
      paymentSchema.safeParse({ ...base, amount: "98", allocations: [{ targetDocumentId: "i1", amount: "100", withholdingAmount: "2", withholdingCodeId: "" }] }).success,
    ).toBe(false);
  });

  it("totals cash applied net of withholding", () => {
    const t = paymentTotals([{ amount: "11200", withholdingAmount: "200" }, { amount: "300", withholdingAmount: "" }]);
    expect([t.applied.toFixed(2), t.withheld.toFixed(2), t.cashApplied.toFixed(2)]).toEqual(["11500.00", "200.00", "11300.00"]);
  });
});
