import { expect, test, type Page } from "@playwright/test";

// A US client billed in dollars: the invoice takes the recorded rate, the payment arrives at a
// better rate, and the difference is posted as a realized exchange gain.

async function pick(page: Page, label: string, search: string, option: RegExp) {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByPlaceholder("Search…").fill(search);
  await page.getByRole("option", { name: option }).first().click();
  await expect(page.getByPlaceholder("Search…")).toHaveCount(0);
}

test("accountant invoices a client in dollars and records the payment at another rate", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("accountant@ledgerflow.test");
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/o\/bayani-trading\/dashboard$/);

  await page.goto("/o/bayani-trading/sales/invoices/new");
  await pick(page, "Customer", "Pacific", /Pacific Analytics/);
  await page.getByLabel("Invoice date").fill("2026-10-20");
  await expect(page.getByLabel("Exchange rate (1 USD in PHP)")).toHaveAttribute("placeholder", "58.5");
  await page.getByLabel("Description for line 1").fill("Dashboard build");
  await page.getByLabel("Rate for line 1").fill("1000");
  await page.getByRole("combobox", { name: "VAT for line 1" }).click();
  await page.getByRole("option", { name: /Zero-rated/ }).click();
  await expect(page.getByTestId("document-total")).toHaveText("$1,000.00");
  await expect(page.getByTestId("base-total")).toHaveText("≈ ₱58,500.00 at 58.5");
  await page.getByRole("button", { name: "Save and post" }).click();

  await expect(page.getByRole("heading", { name: /^INV-\d{5}$/ })).toBeVisible();
  const number = (await page.getByRole("heading", { name: /^INV-\d{5}$/ }).textContent())!;
  await expect(page.getByText("· USD at 58.5")).toBeVisible();
  await expect(page.getByText("₱58,500.00").first()).toBeVisible();

  await page.getByRole("link", { name: "Record payment" }).click();
  await expect(page.getByLabel(`Payment for ${number}`)).toHaveValue("1000.00");
  await page.getByLabel("Payment date").fill("2026-10-28");
  await page.getByLabel("Exchange rate (1 USD in PHP)").fill("59.10");
  await expect(page.getByTestId("base-amount")).toHaveText("≈ ₱59,100.00 at 59.10");
  await page.getByRole("button", { name: "Record payment" }).click();

  await expect(page.getByRole("heading", { name: /^Payment PR-\d{5}$/ })).toBeVisible();
  await expect(page.getByText("4900 Realized Foreign Exchange Gain or Loss")).toBeVisible();
  await expect(page.getByText("₱600.00")).toBeVisible();
});
