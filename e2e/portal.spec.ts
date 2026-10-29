import { expect, test, type Page } from "@playwright/test";

// A customer opens their portal link (no sign-in), downloads an invoice and pays it through the
// test gateway; the payment is recorded and the invoice shows as paid.

const PORTAL = "/portal/demo-sari-sari-hub-portal";

async function pick(page: Page, label: string, search: string, option: RegExp) {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByPlaceholder("Search…").fill(search);
  await page.getByRole("option", { name: option }).first().click();
  await expect(page.getByPlaceholder("Search…")).toHaveCount(0);
}

test("a customer pays an invoice from the portal", async ({ page, browser }) => {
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

  // The customer, signed out.
  const customer = await (await browser.newContext()).newPage();
  await customer.goto(PORTAL);
  await expect(customer.getByRole("heading", { name: "Sari-Sari Hub" })).toBeVisible();
  const row = customer.getByRole("row", { name: new RegExp(number) });
  await expect(row).toBeVisible();
  const pdfHref = await row.getByRole("link", { name: "PDF" }).getAttribute("href");
  const pdf = await customer.request.get(pdfHref!);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");

  await row.getByRole("button", { name: `Pay ${number}` }).click();
  await expect(customer.getByRole("heading", { name: "Test checkout" })).toBeVisible();
  await customer.getByRole("button", { name: "Pay now" }).click();
  await expect(customer.getByText("Thank you, your payment was received.")).toBeVisible();
  await expect(customer.getByRole("row", { name: new RegExp(`${number}.*Paid`) })).toBeVisible();

  // Back at the office the invoice is paid by an online payment.
  await page.reload();
  await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();

  await customer.goto("/portal/not-a-real-token");
  await expect(customer.getByRole("heading", { name: "This link is no longer valid" })).toBeVisible();
});
