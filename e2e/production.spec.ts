import { expect, test } from "@playwright/test";

// Phase 7 production against the seed: the custom drone frame's BOM (2 per run: 0.5 roll of PLA,
// 4 h printing on Bambu printer 1 at 180/h, 1 h assembly at 120/h, packaging 35).

test("accountant completes production from a BOM with actual hours", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("accountant@ledgerflow.test");
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/o\/bayani-trading\/dashboard$/);

  // The BOM opens and saves unchanged.
  await page.getByRole("link", { name: "BOMs" }).click();
  await page.getByRole("link", { name: "Standard" }).click();
  await expect(page.getByRole("heading", { name: "Custom drone frame — Standard" })).toBeVisible();
  await expect(page.getByLabel("Hours for step 1")).toHaveValue("4");
  await page.getByRole("button", { name: "Save BOM" }).click();
  await expect(page).toHaveURL(/\/inventory\/boms$/);

  // Make 2: the lines come from the BOM; printing took 5 hours instead of 4.
  await page.goto("/o/bayani-trading/inventory/production/new");
  await page.getByRole("combobox", { name: "BOM" }).click();
  await page.getByPlaceholder("Search…").fill("drone");
  await page.getByRole("option", { name: /Custom drone frame — Standard/ }).click();
  await page.getByLabel("Quantity to make").fill("2");
  await expect(page.getByLabel("Quantity of material 1")).toHaveValue("0.5");
  await page.getByLabel("Hours for step 1").fill("5");
  await expect(page.locator("p", { hasText: "Estimated cost:" })).toContainText("₱1,505.00");
  await page.getByRole("button", { name: "Complete production" }).click();

  await expect(page.getByRole("heading", { name: /^MO-\d{5}$/ })).toBeVisible();
  // 450 filament + 5 × 180 + 120 + 35.
  await expect(page.getByRole("row", { name: /Process cost/ })).toContainText("₱1,055.00");
  await expect(page.getByText("₱1,505.00").first()).toBeVisible();
  await expect(page.getByRole("row", { name: /^5200 Applied Production Costs/ })).toBeVisible();

  // A planned order from the seed is completed from its page.
  await page.goto("/o/bayani-trading/inventory/production");
  const planned = page.getByRole("row", { name: /Planned/ }).first();
  if ((await planned.count()) > 0) {
    await planned.getByRole("link").first().click();
    await page.getByRole("button", { name: "Complete production" }).click();
    await expect(page.getByRole("heading", { name: /^MO-\d{5}$/ })).toBeVisible();
  }

  // The finished goods are in stock.
  await page.goto("/o/bayani-trading/inventory/stock");
  await expect(page.getByRole("row", { name: /Custom drone frame/ }).first()).toBeVisible();
});
