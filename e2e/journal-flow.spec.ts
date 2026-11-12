import { expect, test, type Page } from "@playwright/test";

// Main Phase 1 flow against the local Supabase stack (`npx supabase start`, seeded):
// sign up → onboard a VAT-registered business → post a manual journal → see the ledger
// balance → edit it (reversal + re-post) → void it.

async function chooseOption(page: Page, label: string, option: RegExp) {
  await page.getByLabel(label).click();
  await page.getByRole("option", { name: option }).click();
}

test("new business posts, edits and voids a manual journal", async ({ page }) => {
  const stamp = Date.now();
  const email = `e2e-${stamp}@ledgerflow.test`;

  await page.goto("/signup");
  await page.getByLabel("Your name").fill("E2E Tester");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password").fill(`E2e-password-${stamp}`);
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page).toHaveURL(/\/onboarding$/);
  await page.getByLabel("Business name").fill(`E2E Trading ${stamp}`);
  await page.getByLabel("TIN").fill("123-456-789");
  await page.getByLabel("Start recording from").fill("2026-01-01");
  await page.getByRole("button", { name: "Create organization" }).click();

  // Money accounts at setup: name the main bank, add GCash.
  await expect(page).toHaveURL(new RegExp(`/o/e2e-trading-${stamp}/setup/accounts$`));
  await page.getByLabel("Last 4 digits").fill("1234");
  await page.getByRole("button", { name: "GCash" }).click();
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page).toHaveURL(new RegExp(`/o/e2e-trading-${stamp}/dashboard$`));
  await expect(page.getByRole("heading", { name: `E2E Trading ${stamp}` })).toBeVisible();

  await page.goto(`/o/e2e-trading-${stamp}/banking`);
  await expect(page.getByText("GCash").first()).toBeVisible();
  await expect(page.getByText("BPI Current Account").first()).toBeVisible();
  await page.goto(`/o/e2e-trading-${stamp}/dashboard`);

  // New journal
  await page.getByRole("link", { name: "Manual journals" }).first().click();
  await page.getByRole("link", { name: "New journal" }).click();
  await page.getByLabel("Date").fill("2026-02-01");
  await page.getByLabel("Reference").fill("Owner investment");
  await chooseOption(page, "Account for line 1", /Cash on Hand/);
  await page.getByLabel("Debit for line 1").fill("1,000.00");
  await chooseOption(page, "Account for line 2", /Owner's Capital/);
  await page.getByLabel("Credit for line 2").fill("1000");
  await expect(page.getByText("Balanced")).toBeVisible();
  await page.getByRole("button", { name: "Save and post" }).click();

  await expect(page.getByRole("heading", { name: "JV-00001" })).toBeVisible();
  await expect(page.getByText("Posted", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Posted as JV-00001")).toBeVisible();

  // The ledger balance shows on the chart of accounts.
  await page.getByRole("link", { name: "Chart of accounts" }).click();
  await expect(page).toHaveURL(/\/accountant\/accounts$/);
  await expect(page.getByRole("row", { name: /Cash on Hand/ })).toContainText("₱1,000.00");

  // Edit the posted journal: the original is reversed and the corrected entry posted.
  await page.getByRole("link", { name: "Manual journals" }).first().click();
  await page.getByRole("link", { name: "JV-00001" }).click();
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await page.getByLabel("Debit for line 1").fill("1500");
  await page.getByLabel("Credit for line 2").fill("1500");
  await page.getByRole("button", { name: "Save and re-post" }).click();
  await expect(page.getByRole("heading", { name: "JV-00001" })).toBeVisible();
  await expect(page.getByText("Reversal")).toBeVisible();

  // Void
  await page.getByRole("button", { name: "Void" }).click();
  await page.getByPlaceholder("Reason (optional)").fill("Test entry");
  await page.getByRole("button", { name: "Void journal" }).click();
  await expect(page.getByText("Void", { exact: true }).first()).toBeVisible();

  await page.getByRole("link", { name: "Chart of accounts" }).click();
  await expect(page).toHaveURL(/\/accountant\/accounts$/);
  await expect(page.getByRole("row", { name: /Cash on Hand/ })).not.toContainText("₱");
});

test("seeded owner switches between the VAT and non-VAT demo organizations", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("owner@ledgerflow.test");
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/o\/[a-z-]+\/dashboard$/);

  await page.goto("/o/bayani-trading/settings/tax");
  await expect(page.getByRole("cell", { name: "VAT-registered" })).toBeVisible();

  await page.getByRole("button", { name: "Switch organization" }).first().click();
  await page.getByRole("menuitem", { name: "Lakbay Design" }).click();
  await expect(page).toHaveURL(/\/o\/lakbay-design\/dashboard$/);

  await page.goto("/o/lakbay-design/settings/tax");
  await expect(page.getByRole("cell", { name: "Non-VAT" })).toBeVisible();
  await expect(page.getByText("PT3")).toBeVisible();
});
