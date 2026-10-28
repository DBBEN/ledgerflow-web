import { describe, expect, it } from "vitest";
import { journalSchema, journalTotals, toRpcLines } from "./schemas";

const line = (accountId: string, debit: string, credit: string) => ({ accountId, description: "", debit, credit });

describe("journal schema", () => {
  it("accepts a balanced journal", () => {
    const result = journalSchema.safeParse({
      documentDate: "2026-02-01",
      reference: "",
      notes: "",
      lines: [line("a", "1,250.10", ""), line("b", "", "1250.10")],
    });
    expect(result.success).toBe(true);
  });

  it("rejects an unbalanced journal", () => {
    const result = journalSchema.safeParse({
      documentDate: "2026-02-01",
      reference: "",
      notes: "",
      lines: [line("a", "100", ""), line("b", "", "99.99")],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((i) => i.message === "Debits and credits must be equal")).toBe(true);
  });

  it("requires exactly one side per line", () => {
    const result = journalSchema.safeParse({
      documentDate: "2026-02-01",
      reference: "",
      notes: "",
      lines: [line("a", "10", "10"), line("b", "", "")],
    });
    expect(result.success).toBe(false);
  });

  it("rejects more than two decimal places", () => {
    expect(
      journalSchema.safeParse({ documentDate: "2026-02-01", reference: "", notes: "", lines: [line("a", "0.005", ""), line("b", "", "0.005")] }).success,
    ).toBe(false);
  });

  it("totals with decimals, not floats", () => {
    const totals = journalTotals([line("a", "0.10", ""), line("a", "0.20", ""), line("b", "", "0.30")]);
    expect(totals.debit.equals(totals.credit)).toBe(true);
  });

  it("formats lines for the RPC", () => {
    expect(toRpcLines([line("a", "1,000", "")])).toEqual([{ account_id: "a", description: null, debit: "1000.00", credit: "0.00" }]);
  });
});
