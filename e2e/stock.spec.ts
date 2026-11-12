import { expect, test, type Page } from "@playwright/test";

// Phase 7 stock against the seed (Bayani Trading): wireless earbuds in the main warehouse and the
// Quezon City store. Quantities are read before and after, so the test can run again.

async function pick(page: Page, label: string, search: string, option: RegExp) {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByPlaceholder("Search…").fill(search);
  await page.getByRole("option", { name: option }).first().click();
  await expect(page.getByPlaceholder("Search…")).toHaveCount(0);
}

async function onHand(page: Page, warehouse: string) {
  await page.goto("/o/bayani-trading/inventory/stock");
  const row = page.getByRole("row", { name: new RegExp(`Wireless earbuds.*${warehouse}`) });
  if ((await row.count()) === 0) return 0;
  const text = (await row.getByRole("cell").nth(2).textContent()) ?? "0";
  return Number(text.replace(/[^\d.-]/g, ""));
}

test("accountant adjusts, transfers and sells stock from a chosen warehouse", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("accountant@ledgerflow.test");
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/o\/bayani-trading\/dashboard$/);

  const main0 = await onHand(page, "Main warehouse");
  const qc0 = await onHand(page, "Quezon City store");

  // Found 5 in the main warehouse at 640 each.
  await page.getByRole("link", { name: "Adjust stock" }).click();
  await pick(page, "Item for line 1", "earbuds", /Wireless earbuds/);
  await page.getByRole("combobox", { name: "In or out for line 1" }).click();
  await page.getByRole("option", { name: "Add" }).click();
  await page.getByLabel("Quantity for line 1").fill("5");
  await page.getByLabel("Unit cost for line 1").fill("640");
  await page.getByLabel("Reference").fill("Year-end count");
  await page.getByRole("button", { name: "Save inventory adjustment" }).click();
  await expect(page.getByRole("heading", { name: /^ADJ-\d{5}$/ })).toBeVisible();
  await expect(page.getByText("Added")).toBeVisible();
  expect(await onHand(page, "Main warehouse")).toBe(main0 + 5);

  // Move 3 to the store by van.
  await page.getByRole("link", { name: "Transfer stock" }).click();
  await page.getByRole("combobox", { name: "To" }).click();
  await page.getByRole("option", { name: "Quezon City store" }).click();
  await page.getByRole("combobox", { name: "Vehicle" }).click();
  await page.getByRole("option", { name: /L300 van/ }).click();
  await pick(page, "Item for line 1", "earbuds", /Wireless earbuds/);
  await expect(page.getByText(`On hand: ${main0 + 5} pc`)).toBeVisible();
  await page.getByLabel("Quantity for line 1").fill("3");
  await page.getByRole("button", { name: "Save transfer order" }).click();
  await expect(page.getByRole("heading", { name: /^TO-\d{5}$/ })).toBeVisible();
  await expect(page.getByText("Main warehouse → Quezon City store")).toBeVisible();
  expect(await onHand(page, "Quezon City store")).toBe(qc0 + 3);

  // Sell 2 from the store: the invoice ships from the chosen warehouse and books COGS.
  await page.goto("/o/bayani-trading/sales/invoices/new");
  await pick(page, "Customer", "Sari", /Sari-Sari Hub/);
  await page.getByRole("combobox", { name: "Ship from" }).click();
  await page.getByRole("option", { name: "Quezon City store" }).click();
  await pick(page, "Item for line 1", "earbuds", /Wireless earbuds/);
  await page.getByLabel("Quantity for line 1").fill("2");
  await page.getByRole("button", { name: "Save and post" }).click();
  await expect(page.getByRole("heading", { name: /^INV-\d{5}$/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /^5000 Cost of Goods Sold/ }).first()).toBeVisible();
  expect(await onHand(page, "Quezon City store")).toBe(qc0 + 1);

  // The stock card lists the movements.
  await page.getByRole("link", { name: "Wireless earbuds" }).first().click();
  await expect(page.getByRole("heading", { name: "Wireless earbuds" })).toBeVisible();
  await expect(page.getByRole("row", { name: /Sale.*Quezon City store/ }).first()).toBeVisible();
});
