import { describe, expect, it } from "vitest";
import { ACCOUNT_SUBTYPES, SUBTYPE_LABELS, accountSchema, accountTypeOf } from "./schemas";

describe("account schema", () => {
  it("maps every subtype to a type and a label", () => {
    for (const subtype of ACCOUNT_SUBTYPES) {
      expect(SUBTYPE_LABELS[subtype]).toBeTruthy();
      expect(["asset", "liability", "equity", "income", "expense"]).toContain(accountTypeOf(subtype));
    }
    expect(accountTypeOf("output_tax")).toBe("liability");
    expect(accountTypeOf("cost_of_goods_sold")).toBe("expense");
  });

  it("validates codes", () => {
    const base = { name: "Rent", accountSubtype: "expense" as const, parentId: null, description: "" };
    expect(accountSchema.safeParse({ ...base, code: "6100" }).success).toBe(true);
    expect(accountSchema.safeParse({ ...base, code: "61 00" }).success).toBe(false);
  });
});
