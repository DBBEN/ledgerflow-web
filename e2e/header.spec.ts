import { expect, test, type Page } from "@playwright/test";

// The header's + New menu offers what the role can create; the bell lists what needs attention;
// Settings sits in the header for roles that have it.

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/o\/bayani-trading\/dashboard$/);
}

test("staff create from + New; no accounting entries offered", async ({ page }) => {
  await signIn(page, "staff@ledgerflow.test");
  await page.getByRole("button", { name: "New", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Sales order" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Manual journal" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Invoice" }).click();
  await expect(page).toHaveURL(/\/sales\/invoices\/new$/);
});

test("the accountant sees approvals in the bell and opens a new money account", async ({ page }) => {
  await signIn(page, "accountant@ledgerflow.test");
  await page.getByRole("button", { name: /^Notifications/ }).click();
  const approvals = page.getByRole("menuitem", { name: /waiting for your approval/ });
  await expect(approvals).toBeVisible();
  await approvals.click();
  await expect(page.getByRole("heading", { name: "Approvals" })).toBeVisible();

  await page.getByRole("button", { name: "New", exact: true }).click();
  await page.getByRole("menuitem", { name: "Bank, e-wallet or cash account" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();

  await page.goto("/o/bayani-trading/dashboard");
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings\/organization$/);
});
