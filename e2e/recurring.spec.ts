import { expect, test, type Page } from "@playwright/test";

// Staff makes an invoice recurring, runs what is due and finds the new invoice, posted, linked
// back to its schedule.

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("staff@ledgerflow.test");
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/o\/bayani-trading\/dashboard$/);
}

test("staff repeats an invoice every month", async ({ page }) => {
  await signIn(page);
  // A seeded invoice no schedule created (those offer "Use for future ones" instead).
  await page.goto("/o/bayani-trading/sales/invoices");
  await page.getByRole("link", { name: "INV-00001", exact: true }).click();
  await expect(page.getByRole("heading", { name: "INV-00001" })).toBeVisible();

  await page.getByRole("button", { name: "Make recurring" }).click();
  const dialog = page.getByRole("dialog");
  const name = `E2E retainer ${Date.now()}`;
  await dialog.getByLabel("Name").fill(name);
  // A week ago, so exactly one invoice is due when the schedule runs.
  const firstDate = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
  await dialog.getByLabel("First date").fill(firstDate);
  await dialog.getByText("Post each invoice automatically").click();
  await dialog.getByRole("button", { name: "Create schedule" }).click();

  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByText(`Every month from ${firstDate}, with no end date`)).toBeVisible();
  await expect(page.getByText("Nothing yet.")).toBeVisible();

  await page.getByRole("link", { name: "Recurring invoices" }).first().click();
  await page.getByRole("button", { name: "Run what's due" }).click();
  await expect(page.getByText(/document\(s\) created|Nothing is due today/)).toBeVisible();

  await page.getByRole("link", { name }).click();
  const created = page.getByRole("link", { name: /^INV-\d{5}$/ });
  await expect(created).toHaveCount(1);
  await created.click();
  await expect(page.getByText(firstDate).first()).toBeVisible();
  await expect(page.getByText("Open", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Created by")).toBeVisible();
  await expect(page.getByRole("button", { name: "Use for future ones" })).toBeVisible();
});
