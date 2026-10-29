import { describe, expect, it } from "vitest";
import { approvalSettingsSchema, fromStoredSettings, toStoredSettings } from "./schemas";

describe("approval settings", () => {
  it("round-trips the stored settings", () => {
    const stored = { enabled: true, document_types: ["invoice", "bill"], min_amount: 10000 };
    const input = fromStoredSettings(stored);
    expect(input).toEqual({ enabled: true, documentTypes: ["invoice", "bill"], minAmount: "10000" });
    expect(toStoredSettings(approvalSettingsSchema.parse(input))).toEqual(stored);
  });

  it("treats an empty amount as every amount, and rejects other text", () => {
    expect(toStoredSettings(approvalSettingsSchema.parse({ enabled: true, documentTypes: [], minAmount: "" })).min_amount).toBeNull();
    expect(approvalSettingsSchema.safeParse({ enabled: true, documentTypes: [], minAmount: "ten" }).success).toBe(false);
    expect(approvalSettingsSchema.safeParse({ enabled: true, documentTypes: ["journal"], minAmount: "" }).success).toBe(false);
  });

  it("ignores unknown stored types", () => {
    expect(fromStoredSettings({ enabled: false, document_types: ["journal", "expense"] }).documentTypes).toEqual(["expense"]);
  });
});
