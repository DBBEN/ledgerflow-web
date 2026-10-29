import { expect, test, type Page } from "@playwright/test";

// Phase 4 against the local Supabase stack with seed data (Bayani Trading): the statements
// render from the ledger and balance, filters live in the URL, exports download, search finds
// documents.

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("accountant@ledgerflow.test");
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/o\/bayani-trading\/dashboard$/);
}

const amountIn = async (page: Page, label: string) =>
  (await page.getByRole("row", { name: new RegExp(`^${label}`) }).last().getByRole("cell").nth(1).textContent())?.trim();

test("accountant reads the financial statements and exports them", async ({ page }) => {
  await signIn(page);

  await page.goto("/o/bayani-trading/reports");
  await page.getByRole("main").getByRole("link", { name: /^Profit and loss/ }).click();
  await expect(page.getByRole("heading", { name: "Profit and loss" })).toBeVisible();
  await expect(page.getByRole("row", { name: /^Net profit/ })).toBeVisible();

  // Switching to the cash basis is a URL change, so the view can be shared.
  await page.getByLabel("Basis").click();
  await page.getByRole("option", { name: "Cash" }).click();
  await expect(page).toHaveURL(/basis=cash/);
  await expect(page.getByText(/Cash basis: invoices, bills and credits count/)).toBeVisible();

  // Balance sheet: assets equal liabilities and equity.
  await page.goto("/o/bayani-trading/reports/balance-sheet");
  const assets = await amountIn(page, "Total assets");
  expect(assets).toMatch(/^₱/);
  expect(await amountIn(page, "Total liabilities and equity")).toBe(assets);
  await expect(page.getByText(/Please report this/)).toHaveCount(0);

  // Cash flow reconciles beginning to ending cash.
  await page.goto("/o/bayani-trading/reports/cash-flow");
  await expect(page.getByRole("row", { name: /^Cash at end of period/ })).toBeVisible();
  await expect(page.getByText(/does not equal ending cash/)).toHaveCount(0);

  // Sales open by item, transaction by transaction; CSV export.
  await page.goto("/o/bayani-trading/reports/sales");
  await expect(page.getByRole("heading", { name: "Sales by item" })).toBeVisible();
  await expect(page.getByRole("row", { name: /^Total Bond paper A4 \(ream\)/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /SR-\d{5}.*Sales receipt.*Walk-in.*Paid/ }).first()).toBeVisible();
  const csv = await page.request.get("/api/reports/bayani-trading/sales?format=csv");
  expect(csv.headers()["content-type"]).toContain("text/csv");
  expect((await csv.text()).split("\r\n")[0]).toBe("Date,Transaction #,Type,Customer,Status,Qty,Amount (excl. VAT),Total");
  await page.goto("/o/bayani-trading/reports/expenses");
  await expect(page.getByRole("heading", { name: "Expenses by item" })).toBeVisible();

  const pdf = await page.request.get("/api/reports/bayani-trading/balance-sheet?format=pdf");
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
});

test("global search finds a vendor and its bills", async ({ page }) => {
  await signIn(page);
  await page.getByRole("searchbox", { name: "Search" }).fill("Makati");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=Makati/);
  await expect(page.getByRole("link", { name: /^Makati Prime Realty/ })).toBeVisible();
  await page.getByRole("link", { name: /^BILL-\d{5}/ }).first().click();
  await expect(page.getByRole("heading", { name: /^BILL-\d{5}$/ })).toBeVisible();
});
