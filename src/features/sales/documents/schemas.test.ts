import { describe, expect, it } from "vitest";
import { calculateLines } from "@/lib/tax/calculate";
import { discountRate, emptySalesLine, previewInput, salesDocumentSchema, salesDocumentSchemaFor, toRpcSalesDocument } from "./schemas";

const header = {
  contactId: "c1", documentDate: "2026-02-01", dueDate: "", expiryDate: "", paymentTermsId: "", reference: "", notes: "",
  termsText: "", pricesIncludeTax: false, isOpening: false, creditForInvoiceId: "", cashAccountId: "", paymentMethod: "", exchangeRate: "",
};

describe("sales document schema", () => {
  it("converts percentages and strips grouping for the RPC", () => {
    const v = salesDocumentSchema.parse({
      ...header,
      lines: [{ ...emptySalesLine(), description: "Design", quantity: "2", unitPrice: "1,250.50", discountPercent: "12.5" }],
    });
    expect(toRpcSalesDocument(v).lines[0]).toMatchObject({ quantity: "2", unit_price: "1250.50", discount_rate: "0.125" });
    expect(discountRate("")).toBe("0");
  });

  it("needs a customer, except on a sales receipt, which needs the account paid into", () => {
    const lines = [{ ...emptySalesLine(), description: "Coffee", unitPrice: "120" }];
    expect(salesDocumentSchemaFor("invoice").safeParse({ ...header, contactId: "", lines }).success).toBe(false);
    expect(salesDocumentSchemaFor("sales_receipt").safeParse({ ...header, contactId: "", lines }).success).toBe(false);
    expect(salesDocumentSchemaFor("sales_receipt").safeParse({ ...header, contactId: "", cashAccountId: "cash", lines }).success).toBe(true);
  });

  it("requires an item or a description, and a positive quantity", () => {
    expect(salesDocumentSchema.safeParse({ ...header, lines: [{ ...emptySalesLine(), unitPrice: "10" }] }).success).toBe(false);
    expect(
      salesDocumentSchema.safeParse({ ...header, lines: [{ ...emptySalesLine(), description: "x", quantity: "0", unitPrice: "1" }] }).success,
    ).toBe(false);
  });

  it("previews with the line's VAT code and the customer's withholding", () => {
    const input = previewInput(
      [{ ...emptySalesLine(), description: "Consulting", unitPrice: "10000", taxCodeId: "vat", withholdingCodeId: "wc" }],
      {
        isVat: true, pricesIncludeTax: false, percentageTaxRate: null, isOpening: false,
        vatCodes: [{ id: "vat", rate: "0.120000", vat_treatment: "vatable" }],
        withholdingCodes: [{ id: "wc", rate: "0.020000" }],
      },
    );
    const result = calculateLines(input);
    expect(result.totals).toMatchObject({ total: "11200.00", tax_total: "1200.00", withholding_total: "200.00" });
  });

  it("ignores VAT for non-VAT sellers and opening invoices", () => {
    const ctx = {
      isVat: true, pricesIncludeTax: true, percentageTaxRate: null, isOpening: true,
      vatCodes: [{ id: "vat", rate: "0.12", vat_treatment: "vatable" as const }], withholdingCodes: [],
    };
    const result = calculateLines(previewInput([{ ...emptySalesLine(), description: "x", unitPrice: "5000", taxCodeId: "vat" }], ctx));
    expect(result.totals).toMatchObject({ total: "5000.00", tax_total: "0.00" });
  });
});
