import { expect, test, type Page } from "@playwright/test";

// The menu and pages follow the user's role (seed: staff at Bayani, read-only at Lakbay,
// accountant at Bayani). Pages a role doesn't open are a 404; the database refuses the
// actions regardless (pgTAP).

async function signIn(page: Page, email: string, home: RegExp) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(home);
}

const menu = (page: Page) => page.getByRole("navigation", { name: "Main" }).first();

test("staff sees sales, purchases and reports, not banking, accountant or settings", async ({ page }) => {
  await signIn(page, "staff@ledgerflow.test", /\/o\/bayani-trading\/dashboard$/);
  await expect(menu(page).getByRole("link", { name: "Invoices", exact: true })).toBeVisible();
  await expect(menu(page).getByRole("link", { name: "Bills", exact: true })).toBeVisible();
  await expect(menu(page).getByRole("link", { name: "Profit and loss" })).toBeVisible();
  for (const hidden of ["Accounts", "Transfers", "Chart of accounts", "Manual journals"]) {
    await expect(menu(page).getByRole("link", { name: hidden, exact: true })).toHaveCount(0);
  }
  await expect(page.getByRole("link", { name: "Settings" })).toHaveCount(0);
  expect((await page.goto("/o/bayani-trading/banking"))?.status()).toBe(404);
  expect((await page.goto("/o/bayani-trading/accountant/journals"))?.status()).toBe(404);
  expect((await page.goto("/o/bayani-trading/settings/users"))?.status()).toBe(404);
});

test("read-only sees reports but no settings", async ({ page }) => {
  await signIn(page, "viewer@ledgerflow.test", /\/o\/lakbay-design\/dashboard$/);
  await expect(menu(page).getByRole("link", { name: "All reports" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Settings" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "New" })).toHaveCount(0);
  expect((await page.goto("/o/lakbay-design/settings"))?.status()).toBe(404);
});

test("accountant sees banking and the settings an accountant manages", async ({ page }) => {
  await signIn(page, "accountant@ledgerflow.test", /\/o\/bayani-trading\/dashboard$/);
  await expect(menu(page).getByRole("link", { name: "Bank rules" })).toBeVisible();
  await expect(menu(page).getByRole("link", { name: "Manual journals" })).toBeVisible();
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings\/organization$/);
  await expect(page.getByRole("link", { name: "Tax", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Users & roles" })).toHaveCount(0);
  expect((await page.goto("/o/bayani-trading/settings/users"))?.status()).toBe(404);
});
