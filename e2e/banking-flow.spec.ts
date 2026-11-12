import { expect, test, type Page } from "@playwright/test";

// Phase 5 against the local Supabase stack with seed data (Bayani Trading): import a bank
// statement (duplicates skipped on re-import), record a line from it, and transfer between
// accounts.

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("accountant@ledgerflow.test");
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/o\/bayani-trading\/dashboard$/);
}

async function pick(page: Page, label: string, search: string, option: RegExp) {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByPlaceholder("Search…").fill(search);
  await page.getByRole("option", { name: option }).first().click();
  await expect(page.getByPlaceholder("Search…")).toHaveCount(0);
}

test("accountant imports a statement, records a line and transfers to GCash", async ({ page }) => {
  await signIn(page);
  const stamp = Date.now().toString().slice(-6);
  const csv = Buffer.from(
    ["Date,Description,Reference,Debit,Credit", `10/29/2026,ATM FEE ${stamp},,15.00,`, `10/29/2026,BANK INTEREST CREDIT ${stamp},,,25.50`].join("\n"),
  );
  const file = { name: `statement-${stamp}.csv`, mimeType: "text/csv", buffer: csv };

  await page.goto("/o/bayani-trading/banking");
  await page.getByRole("main").getByRole("link", { name: /Cash in Bank 1020/ }).click();
  await page.getByRole("link", { name: "Import statement" }).click();
  await page.getByLabel("Statement file").setInputFiles(file);
  await expect(page.getByText(`ATM FEE ${stamp}`)).toBeVisible();
  await page.getByRole("button", { name: "Import 2 lines" }).click();
  // Back on the account, the imported lines wait for review.
  await expect(page.getByRole("row", { name: new RegExp(`ATM FEE ${stamp}`) })).toBeVisible();

  // The same file again adds nothing.
  await page.getByRole("link", { name: "Import statement" }).click();
  await page.getByLabel("Statement file").setInputFiles(file);
  await page.getByRole("button", { name: "Import 2 lines" }).click();
  await expect(page.getByText("0 imported, 2 already there")).toBeVisible();

  // Record the fee as bank charges.
  const row = page.getByRole("row", { name: new RegExp(`ATM FEE ${stamp}`) });
  await row.getByRole("button", { name: "Review" }).click();
  await page.getByRole("tab", { name: "Record new" }).click();
  await page.getByRole("radio", { name: "Other" }).click();
  await pick(page, "Account", "6220", /6220 Bank Charges/);
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await expect(page.getByText("Recorded", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Reviewed" }).click();
  await expect(page.getByRole("row", { name: new RegExp(`ATM FEE ${stamp}.*Recorded as JV-\\d{5}`) })).toBeVisible();

  // Transfer to GCash.
  await page.goto("/o/bayani-trading/banking/transfers/new");
  await pick(page, "From account", "1020", /1020 Cash in Bank/);
  await pick(page, "To account", "1040", /1040 GCash/);
  await page.getByLabel("Amount").fill("1000");
  await page.getByRole("button", { name: "Record transfer" }).click();
  await expect(page.getByRole("heading", { name: /^TRF-\d{5}$/ })).toBeVisible();
  await expect(page.getByText("1040 GCash")).toBeVisible();
});
