import { expect, test } from "@playwright/test";

// Phase 8 point of sale against the seed: the cashier at Bayani Trading's front counter (Quezon
// City store) sells by scan and tap, takes cash and GCash, prints a receipt and closes the drawer.

test("a cashier opens the register, sells, prints a receipt and closes", async ({ page, context }) => {
  test.setTimeout(180_000);
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("cashier@ledgerflow.test");
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();

  // Cashiers land on the till and see nothing of the books.
  await expect(page).toHaveURL(/\/o\/bayani-trading\/pos$/);
  await expect(page.getByRole("link", { name: "Till" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Invoices" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Dashboard" })).toHaveCount(0);

  // An earlier run may have left the register open.
  if (await page.getByRole("button", { name: "Open Front counter" }).isVisible()) {
    await page.getByLabel("Cash in the drawer").fill("1000");
    await page.getByRole("button", { name: "Open Front counter" }).click();
  }
  await expect(page.getByRole("heading", { name: "Front counter" })).toBeVisible();

  // Scan the cable, tap the earbuds.
  await page.getByLabel("Scan barcode").fill("4800123456789");
  await page.getByLabel("Scan barcode").press("Enter");
  await page.getByRole("button", { name: "Add Wireless earbuds" }).click();
  await expect(page.getByLabel("Quantity of USB-C cable 1 m")).toHaveValue("1");
  // 299 + 1,299 = 1,598 + 12% VAT.
  await expect(page.getByTestId("pos-total")).toHaveText("₱1,789.76");

  await page.getByRole("button", { name: /^Charge/ }).click();
  await page.getByLabel("Cash received").fill("2000");
  await expect(page.getByTestId("pos-change")).toHaveText("₱210.24");
  await page.getByRole("button", { name: "Complete sale" }).click();
  await expect(page.getByRole("heading", { name: /Sale recorded · SR-\d{5}/ })).toBeVisible();
  await expect(page.getByTestId("pos-done-change")).toHaveText("₱210.24");

  // The receipt opens in a new tab.
  const [receipt] = await Promise.all([context.waitForEvent("page"), page.getByRole("link", { name: "Print receipt" }).click()]);
  await receipt.waitForLoadState();
  await expect(receipt.getByText("TOTAL")).toBeVisible();
  await expect(receipt.getByText("₱1,789.76").first()).toBeVisible();
  await expect(receipt.getByText("Thank you for shopping at Bayani!")).toBeVisible();
  await receipt.close();

  // Next customer pays one cable by GCash.
  await page.getByRole("button", { name: "New sale" }).click();
  await page.getByRole("button", { name: "Add USB-C cable 1 m" }).click();
  await page.getByRole("button", { name: /^Charge/ }).click();
  await page.getByRole("button", { name: "GCash" }).click();
  await page.getByLabel("Reference number").fill("GC-77881");
  await page.getByRole("button", { name: "Complete sale" }).click();
  await expect(page.getByRole("heading", { name: /Sale recorded · SR-\d{5}/ })).toBeVisible();
  await page.getByRole("button", { name: "New sale" }).click();

  // Close: count exactly what is expected.
  await page.getByRole("link", { name: "Close register" }).click();
  await expect(page.getByRole("row", { name: /GCash/ }).first()).toBeVisible();
  const expected = (await page.getByRole("row", { name: /^Expected/ }).getByRole("cell").nth(1).textContent())!.replace(/[^\d.]/g, "");
  await page.getByLabel("Cash counted in the drawer").fill(expected);
  await expect(page.getByText("Matches the expected cash.")).toBeVisible();
  await page.getByRole("button", { name: "Close register" }).click();
  await expect(page.getByText("Closed", { exact: true })).toBeVisible();
});

test("an accountant sets up a register and sees the sessions", async ({ page }) => {
  const stamp = Date.now().toString(36);
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("accountant@ledgerflow.test");
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/o\/bayani-trading\/dashboard$/);

  await page.goto("/o/bayani-trading/settings/pos");
  await page.getByRole("button", { name: "New register" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill(`Kiosk ${stamp}`);
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("row", { name: new RegExp(`Kiosk ${stamp}`) })).toContainText("Main warehouse");

  await page.goto("/o/bayani-trading/pos/sessions");
  await expect(page.getByRole("row", { name: /Front counter/ }).first()).toBeVisible();
});
