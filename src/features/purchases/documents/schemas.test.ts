import { describe, expect, it } from "vitest";
import { calculateLines } from "@/lib/tax/calculate";
import { emptySalesLine } from "@/features/sales/documents/schemas";
import { previewPurchaseInput, purchaseDocumentSchema, supplierTreatment, toRpcPurchaseDocument, type PurchaseDocumentInput } from "./schemas";

const vatCodes = [{ id: "vat12", rate: "0.120000", vat_treatment: "vatable" as const }];
const withholdingCodes = [{ id: "wc010", rate: "0.100000" }];

const base = (overrides: Partial<PurchaseDocumentInput> = {}): PurchaseDocumentInput => ({
  documentType: "bill",
  contactId: "vendor-1",
  documentDate: "2026-03-01",
  dueDate: "",
  paymentTermsId: "",
  reference: "",
  notes: "",
  pricesIncludeTax: false,
  isOpening: false,
  cashAccountId: "",
  paymentMethod: "",
  exchangeRate: "",
  creditForBillId: "",
  lines: [{ ...emptySalesLine(), description: "Legal retainer", unitPrice: "10,000", accountId: "fees", taxCodeId: "vat12", withholdingCodeId: "wc010" }],
  ...overrides,
});

describe("purchaseDocumentSchema", () => {
  it("requires a vendor on bills but not on expenses", () => {
    expect(purchaseDocumentSchema.safeParse(base({ contactId: "" })).success).toBe(false);
    const expense = base({ documentType: "expense", contactId: "", cashAccountId: "bank", lines: [{ ...emptySalesLine(), description: "Taxi", unitPrice: "250", accountId: "travel" }] });
    expect(purchaseDocumentSchema.safeParse(expense).success).toBe(true);
  });

  it("needs a vendor for withholding and an account for expenses", () => {
    const issues = purchaseDocumentSchema.safeParse(base({ documentType: "expense", contactId: "" })).error?.issues.map((i) => i.path.join("."));
    expect(issues).toEqual(expect.arrayContaining(["contactId", "cashAccountId"]));
  });

  it("sends amounts as plain decimal strings", () => {
    const rpc = toRpcPurchaseDocument(purchaseDocumentSchema.parse(base()));
    expect(rpc.lines[0]).toMatchObject({ unit_price: "10000", tax_code_id: "vat12", withholding_code_id: "wc010", discount_rate: "0" });
  });
});

describe("previewPurchaseInput", () => {
  const lines = base().lines;
  const ctx = { vatCodes, withholdingCodes, supplierVatRate: "0.12", pricesIncludeTax: false, isOpening: false };

  it("claims input VAT from a VAT supplier", () => {
    const t = calculateLines(previewPurchaseInput(lines, { ...ctx, isVat: true, vendorVatStatus: "vat_registered" })).totals;
    expect([t.tax_total, t.total, t.withholding_total]).toEqual(["1200.00", "11200.00", "1000.00"]);
  });

  it("claims nothing from a non-VAT supplier", () => {
    const t = calculateLines(previewPurchaseInput(lines, { ...ctx, isVat: true, vendorVatStatus: "non_vat" })).totals;
    expect([t.tax_total, t.total, t.withholding_total]).toEqual(["0.00", "10000.00", "1000.00"]);
  });

  it("withholds on the amount net of VAT when a non-VAT buyer pays a VAT supplier", () => {
    const priced = [{ ...lines[0], unitPrice: "11200" }];
    const t = calculateLines(previewPurchaseInput(priced, { ...ctx, isVat: false, vendorVatStatus: "vat_registered" })).totals;
    expect([t.tax_total, t.total, t.withholding_total]).toEqual(["0.00", "11200.00", "1000.00"]);
  });

  it("classifies the supplier", () => {
    expect(supplierTreatment(true, "exempt")).toEqual({ nonVatSupplier: true, vatSupplierToNonVat: false });
    expect(supplierTreatment(false, "vat_registered")).toEqual({ nonVatSupplier: false, vatSupplierToNonVat: true });
    expect(supplierTreatment(true, "unknown")).toEqual({ nonVatSupplier: false, vatSupplierToNonVat: false });
  });
});
