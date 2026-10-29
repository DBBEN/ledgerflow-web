import { expect, test, type Page } from "@playwright/test";

// A quick walk-in sale: staff records a sales receipt paid in cash, with no customer; it is
// paid at once and its PDF renders.

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("staff@ledgerflow.test");
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/o\/bayani-trading\/dashboard$/);
}

async function pick(page: Page, label: string, search: string, option: RegExp) {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByPlaceholder("Search…").fill(search);
  await page.getByRole("option", { name: option }).first().click();
  await expect(page.getByPlaceholder("Search…")).toHaveCount(0);
}

test("staff records a walk-in sales receipt", async ({ page }) => {
  await signIn(page);
  await page.goto("/o/bayani-trading/sales/receipts/new");
  await expect(page.getByRole("combobox", { name: "Received into" })).toContainText("Cash on Hand");
  await pick(page, "Item for line 1", "Bond", /Bond paper/);
  await page.getByLabel("Quantity for line 1").fill("2");
  await expect(page.getByTestId("document-total")).toHaveText("₱548.80");
  await page.getByRole("button", { name: "Save and post" }).click();

  await expect(page.getByRole("heading", { name: /^SR-\d{5}$/ })).toBeVisible();
  await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Walk-in customer")).toBeVisible();
  await expect(page.getByText(/received into Cash on Hand by cash/)).toBeVisible();

  const href = await page.getByRole("link", { name: /PDF/ }).first().getAttribute("href");
  const pdf = await page.request.get(href!);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
});
