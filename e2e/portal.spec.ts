import { expect, test, type Page } from "@playwright/test";

// A customer opens their portal link (no sign-in), sees how to pay, and reports a payment with
// a screenshot; the accountant confirms it on the invoice, which records the payment.

const PORTAL = "/portal/demo-sari-sari-hub-portal";
// A 1×1 PNG, standing in for a payment screenshot.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

async function pick(page: Page, label: string, search: string, option: RegExp) {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByPlaceholder("Search…").fill(search);
  await page.getByRole("option", { name: option }).first().click();
  await expect(page.getByPlaceholder("Search…")).toHaveCount(0);
}

test("a customer reports a payment from the portal and staff confirm it", async ({ page, browser }) => {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("accountant@ledgerflow.test");
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/o\/bayani-trading\/dashboard$/);
  await page.goto("/o/bayani-trading/sales/invoices/new");
  await pick(page, "Customer", "Sari", /Sari-Sari Hub/);
  await pick(page, "Item for line 1", "Bond", /Bond paper/);
  await page.getByRole("button", { name: "Save and post" }).click();
  await expect(page.getByRole("heading", { name: /^INV-\d{5}$/ })).toBeVisible();
  const number = (await page.getByRole("heading", { name: /^INV-\d{5}$/ }).textContent())!;
  const invoiceUrl = page.url();

  // The customer, signed out.
  const customer = await (await browser.newContext()).newPage();
  await customer.goto(PORTAL);
  await expect(customer.getByRole("heading", { name: "Sari-Sari Hub" })).toBeVisible();
  const row = customer.getByRole("row", { name: new RegExp(number) });
  const pdfHref = await row.getByRole("link", { name: "PDF" }).getAttribute("href");
  expect((await customer.request.get(pdfHref!)).headers()["content-type"]).toBe("application/pdf");

  await row.getByRole("link", { name: `Pay ${number}` }).click();
  await expect(customer.getByRole("heading", { name: `Pay invoice ${number}` })).toBeVisible();
  await expect(customer.getByText("BPI Current Account").first()).toBeVisible();
  await expect(customer.getByText("1234-5678-90")).toBeVisible();
  const reference = `IB-${Date.now()}`;
  await customer.getByLabel("Reference no.").fill(reference);
  await customer.getByLabel("Screenshot or receipt (optional)").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: PNG });
  await customer.getByRole("button", { name: "I've paid" }).click();
  await expect(customer.getByText(/We.ll check your payment/)).toBeVisible();
  await expect(customer.getByRole("row", { name: new RegExp(number) }).getByText("Payment reported, being checked")).toBeVisible();

  // Back at the office: the report is on the invoice, with the screenshot.
  await page.goto(invoiceUrl);
  await expect(page.getByText("Reported by the customer")).toBeVisible();
  await expect(page.getByText(`ref ${reference}`)).toBeVisible();
  await expect(page.getByRole("link", { name: "View screenshot" })).toBeVisible();
  await page.getByRole("button", { name: "Confirm" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText("Payment recorded").first()).toBeVisible();
  await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();

  await customer.goto("/portal/not-a-real-token");
  await expect(customer.getByRole("heading", { name: "This link is no longer valid" })).toBeVisible();
});
