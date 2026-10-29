import { expect, test, type Page } from "@playwright/test";

// Staff posts a large bill, which waits for approval (Bayani needs approval from 50,000); the
// accountant finds it under Approvals and approves it, and it posts with a number.

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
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

test("a large bill from staff is approved by the accountant", async ({ page, browser }) => {
  await signIn(page, "staff@ledgerflow.test");
  await page.goto("/o/bayani-trading/purchases/bills/new");
  await pick(page, "Vendor", "Metro", /Metro Power/);
  const reference = `E2E-${Date.now()}`;
  await page.getByLabel("Vendor's invoice no.").fill(reference);
  await page.getByLabel("Description for line 1").fill("Transformer repair");
  await page.getByLabel("Rate for line 1").fill("60000");
  await page.getByRole("button", { name: "Save and post" }).click();

  await expect(page.getByText("Awaiting approval").first()).toBeVisible();
  await expect(page.getByText(/Waiting for approval: sent by Jessa Villanueva/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Draft bill" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
  const billUrl = page.url();

  const accountant = await (await browser.newContext()).newPage();
  await signIn(accountant, "accountant@ledgerflow.test");
  await accountant.getByRole("link", { name: "Approvals" }).first().click();
  await expect(accountant.getByRole("heading", { name: "Approvals" })).toBeVisible();
  await accountant.goto(billUrl);
  await accountant.getByRole("button", { name: "Approve" }).click();
  await expect(accountant.getByText("Bill approved and posted")).toBeVisible();
  await expect(accountant.getByRole("heading", { name: /^BILL-\d{5}$/ })).toBeVisible();
  await expect(accountant.getByText(/Approved by Paolo Mendoza/)).toBeVisible();
});
