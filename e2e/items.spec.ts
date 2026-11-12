import { expect, test } from "@playwright/test";

// Phase 7 items: one form for selling, buying and making; units and processes added on the spot.

test("accountant adds a tracked item that is bought, made and sold", async ({ page }) => {
  test.setTimeout(120_000);
  const stamp = Date.now().toString(36);
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("accountant@ledgerflow.test");
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/o\/bayani-trading\/dashboard$/);

  await page.getByRole("button", { name: "New" }).click();
  await page.getByRole("menuitem", { name: "Item" }).click();
  await expect(page).toHaveURL(/\/inventory\/items\/new$/);

  await page.getByLabel("Name", { exact: true }).fill(`Drone frame ${stamp}`);
  await page.getByRole("checkbox", { name: "Track inventory" }).check();
  await page.getByRole("checkbox", { name: "Purchased" }).check();
  await page.getByRole("checkbox", { name: "Made" }).check();

  // A unit that isn't on the standard list.
  await page.getByRole("combobox", { name: "Unit" }).click();
  await page.getByRole("option", { name: "+ Add a unit…" }).click();
  await page.getByLabel("New unit", { exact: true }).fill(`kit${stamp.slice(-3)}`);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Unit" })).toContainText(`kit${stamp.slice(-3)}`);

  await page.getByLabel("Selling price").fill("1,200.00");
  // A sales category created from the form.
  await page.getByRole("button", { name: "New", exact: true }).nth(1).click();
  await page.getByLabel("New income account name").fill(`Drone parts ${stamp}`);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("combobox", { name: "Income account" })).toContainText(`Sales › Drone parts ${stamp}`);
  await page.getByRole("checkbox", { name: "Show in point of sale" }).check();

  await page.getByLabel("Cost price").fill("700");
  await expect(page.getByText("Inventory (tracked items are bought into stock)")).toBeVisible();

  await page.getByRole("button", { name: "Add a process" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Process name").fill(`CNC cutting ${stamp}`);
  await dialog.getByLabel("Cost").click();
  await page.getByRole("option", { name: "Per unit of material" }).click();
  await dialog.getByLabel("Rate per unit").fill("2.50");
  await dialog.getByLabel("Material unit").fill("sheet");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("checkbox", { name: new RegExp(`CNC cutting ${stamp}`) })).toBeChecked();

  await page.getByRole("button", { name: "Save item" }).click();
  await expect(page).toHaveURL(/\/inventory\/items$/);
  const row = page.getByRole("row", { name: new RegExp(`Drone frame ${stamp}`) });
  await expect(row).toContainText("Goods (tracked)");
  await expect(row).toContainText("Sell · Purchase · Make · POS");
  await expect(row).toContainText("₱1,200.00");

  // The process is listed with its rate.
  await page.getByRole("link", { name: "Processes" }).click();
  await expect(page.getByRole("row", { name: new RegExp(`CNC cutting ${stamp}`) })).toContainText("Per unit of material");
});
