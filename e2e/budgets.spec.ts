import { expect, test } from "@playwright/test";

// The accountant changes the seeded FY2026 plan and sees it in Budget vs actual.

test("accountant edits a budget and compares it with the books", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("accountant@ledgerflow.test");
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/o\/bayani-trading\/dashboard$/);

  await page.goto("/o/bayani-trading/accountant/budgets");
  await page.getByRole("link", { name: "FY2026 plan" }).click();
  await expect(page.getByRole("heading", { name: "FY2026 plan" })).toBeVisible();

  // Same rent every month: 50,000 in January copied across.
  await page.getByLabel("Rent Expense, Jan").fill("50000");
  await page.getByRole("button", { name: "Use Rent Expense's first month for every month" }).click();
  await expect(page.getByLabel("Rent Expense, Dec")).toHaveValue("50000");
  await page.getByRole("button", { name: "Save budget" }).click();
  await expect(page.getByText("Budget saved")).toBeVisible();

  await page.getByRole("link", { name: "Budget vs actual" }).click();
  await expect(page.getByRole("heading", { name: "Budget vs actual" })).toBeVisible();
  const rent = page.getByRole("row", { name: /6100 Rent Expense/ });
  await expect(rent).toContainText("₱600,000.00");
  await expect(page.getByRole("row", { name: /Net profit/ })).toBeVisible();
});
