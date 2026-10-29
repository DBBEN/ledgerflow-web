import { expect, test, type Page } from "@playwright/test";

// Phase 2 main flow against the local Supabase stack with seed data (Bayani Trading, VAT):
// invoice from an item → post → PDF → email (caught by the local Mailpit inbox) → payment.

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

async function pick(page: Page, label: string, search: string, option: RegExp) {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByPlaceholder("Search…").fill(search);
  await page.getByRole("option", { name: option }).first().click();
  await expect(page.getByPlaceholder("Search…")).toHaveCount(0);
}

test("accountant invoices a customer, emails the PDF and records the payment", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("accountant@ledgerflow.test");
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/o\/bayani-trading\/dashboard$/);

  // New invoice: VAT 12% and the income account come from the item.
  await page.goto("/o/bayani-trading/sales/invoices/new");
  await pick(page, "Customer", "Sari", /Sari-Sari Hub/);
  await pick(page, "Item for line 1", "Bond", /Bond paper/);
  await page.getByLabel("Quantity for line 1").fill("10");
  await expect(page.getByTestId("document-total")).toHaveText("₱2,744.00");
  await page.getByRole("button", { name: "Save and post" }).click();

  await expect(page.getByRole("heading", { name: /^INV-\d{5}$/ })).toBeVisible();
  const number = (await page.getByRole("heading", { name: /^INV-\d{5}$/ }).textContent())!;
  const invoiceUrl = page.url();
  const invoiceId = invoiceUrl.split("/").pop()!;
  await expect(page.getByText("VATable sales")).toBeVisible();

  // PDF renders for the signed-in user.
  const pdf = await page.request.get(`/api/documents/${invoiceId}/pdf`);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");

  // Email it; Mailpit receives the message with the PDF attached.
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Email sent")).toBeVisible();
  const search = await page.request.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`subject:"${number}"`)}`);
  const found = (await search.json()) as { messages: { Attachments: number; To: { Address: string }[] }[] };
  expect(found.messages[0]?.Attachments).toBe(1);
  expect(found.messages[0]?.To[0]?.Address).toBe("orders@sarisarihub.test");

  // Record the payment from the invoice: the invoice is preselected for its balance.
  await page.getByRole("link", { name: "Record payment" }).click();
  await expect(page.getByLabel(`Payment for ${number}`)).toHaveValue("2744.00");
  await expect(page.getByLabel("Amount received")).toHaveValue("2744.00");
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByRole("heading", { name: /^Payment PR-\d{5}$/ })).toBeVisible();

  await page.goto(invoiceUrl);
  await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Balance due")).toBeVisible();
});

test("non-VAT organization invoices without VAT fields", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("owner@ledgerflow.test");
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.goto("/o/lakbay-design/sales/invoices/new");
  await pick(page, "Customer", "Cafe", /Cafe Lumina/);
  await pick(page, "Item for line 1", "Logo", /Logo design/);
  await expect(page.getByLabel("VAT for line 1")).toHaveCount(0);
  await expect(page.getByTestId("document-total")).toHaveText("₱15,000.00");
  await expect(page.getByText(/Percentage tax of ₱450.00 is accrued/)).toBeVisible();
});
