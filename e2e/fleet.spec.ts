import { expect, test } from "@playwright/test";

test("accountant adds a delivery van and a machine", async ({ page }) => {
  const stamp = Date.now().toString(36);
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("accountant@ledgerflow.test");
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/o\/bayani-trading\/dashboard$/);

  await page.getByRole("link", { name: "Fleet" }).click();
  await page.getByRole("button", { name: "New vehicle" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(`Van ${stamp}`);
  await dialog.getByLabel("Plate number").fill("nbc 1234");
  await dialog.getByLabel("Driver").fill("Jun Reyes");
  await dialog.getByLabel("Capacity").fill("1 ton");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("row", { name: new RegExp(`Van ${stamp}`) })).toContainText("NBC 1234");

  await page.getByRole("button", { name: "New machine" }).click();
  await dialog.getByLabel("Name").fill(`Router ${stamp}`);
  await dialog.getByLabel("Hourly rate").fill("350");
  await dialog.getByLabel("Status").click();
  await page.getByRole("option", { name: "In maintenance" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  const row = page.getByRole("row", { name: new RegExp(`Router ${stamp}`) });
  await expect(row).toContainText("₱350.00");
  await expect(row).toContainText("In maintenance");
});
