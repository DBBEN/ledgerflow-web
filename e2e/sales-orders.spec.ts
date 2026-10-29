import { expect, test, type Page } from "@playwright/test";

// Staff takes a customer's order, confirms it, then turns it into an invoice.

async function pick(page: Page, label: string, search: string, option: RegExp) {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByPlaceholder("Search…").fill(search);
  await page.getByRole("option", { name: option }).first().click();
  await expect(page.getByPlaceholder("Search…")).toHaveCount(0);
}

test("staff confirms a sales order and invoices it", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("staff@ledgerflow.test");
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/o\/bayani-trading\/dashboard$/);

  await page.getByRole("link", { name: "Sales orders" }).first().click();
  await expect(page.getByRole("heading", { name: "Sales orders" })).toBeVisible();
  await page.getByRole("link", { name: "New sales order" }).click();
  await pick(page, "Customer", "Sari", /Sari-Sari Hub/);
  await page.getByLabel("Expected shipment date").fill("2026-11-20");
  await pick(page, "Item for line 1", "Bond", /Bond paper/);
  await page.getByLabel("Quantity for line 1").fill("5");
  await page.getByRole("button", { name: "Save and confirm" }).click();

  await expect(page.getByRole("heading", { name: /^SO-\d{5}$/ })).toBeVisible();
  const number = (await page.getByRole("heading", { name: /^SO-\d{5}$/ }).textContent())!;
  await expect(page.getByText("Confirmed", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("· expected 2026-11-20")).toBeVisible();
  await expect(page.getByText("Ledger entries")).toHaveCount(0);

  await page.getByRole("button", { name: "Convert to invoice" }).click();
  await expect(page).toHaveURL(/\/sales\/invoices\/[0-9a-f-]+\/edit$/);
  await expect(page.getByLabel("Reference")).toHaveValue(number);
  await expect(page.getByLabel("Quantity for line 1")).toHaveValue("5");
});
