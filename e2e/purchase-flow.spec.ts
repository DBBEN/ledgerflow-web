import { expect, test, type Page } from "@playwright/test";

// Phase 3 main flow against the local Supabase stack with seed data (Bayani Trading, VAT,
// withholding on): bill with input VAT and EWT → payment → 2307 to issue; expense with a
// receipt attached to private Storage.

async function pick(page: Page, label: string, search: string, option: RegExp) {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByPlaceholder("Search…").fill(search);
  await page.getByRole("option", { name: option }).first().click();
  await expect(page.getByPlaceholder("Search…")).toHaveCount(0);
}

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("accountant@ledgerflow.test");
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/o\/bayani-trading\/dashboard$/);
}

test("accountant records a bill with EWT, pays it and finds the 2307 to issue", async ({ page }) => {
  await signIn(page);

  // The vendor's usual ATC (WC010, 10%) fills in; VAT 12% is claimable from a VAT supplier.
  await page.goto("/o/bayani-trading/purchases/bills/new");
  await pick(page, "Vendor", "Santos", /Santos and Cruz/);
  await page.getByLabel("Description for line 1").fill("Contract review");
  await pick(page, "Account for line 1", "6160", /Professional Fees/);
  await page.getByLabel("Rate for line 1").fill("10000");
  await expect(page.getByTestId("document-total")).toHaveText("₱11,200.00");
  await expect(page.getByText("Payable to vendor")).toBeVisible();
  await page.getByRole("button", { name: "Save and post" }).click();

  const heading = page.getByRole("heading", { name: /^BILL-\d{5}$/ });
  await expect(heading).toBeVisible();
  const number = (await heading.textContent())!;
  const billUrl = page.url();
  await expect(page.getByText("Input VAT", { exact: true })).toBeVisible();
  await expect(page.getByText("EWT withheld", { exact: true })).toBeVisible();

  // Pay it: the bill is preselected for what is owed after EWT.
  await page.getByRole("link", { name: "Record payment" }).click();
  await expect(page.getByLabel(`Payment for ${number}`)).toHaveValue("10200.00");
  await expect(page.getByLabel("Amount paid")).toHaveValue("10200.00");
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByRole("heading", { name: /^Payment PM-\d{5}$/ })).toBeVisible();

  await page.goto(billUrl);
  await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();

  // The vendor's 2307 for the quarter lists the EWT; its PDF renders.
  await page.goto("/o/bayani-trading/purchases/withholding?status=expected");
  const now = new Date();
  const quarter = `Q${Math.ceil((now.getMonth() + 1) / 3)} ${now.getFullYear()}`;
  const row = page.getByRole("row", { name: new RegExp(`Santos and Cruz.*${quarter}`) });
  await expect(row).toBeVisible();
  const href = await row.getByRole("link", { name: "2307" }).getAttribute("href");
  const pdf = await page.request.get(href!);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");
});

test("accountant records an expense and attaches the receipt", async ({ page }) => {
  await signIn(page);

  await page.goto("/o/bayani-trading/purchases/expenses/new");
  await pick(page, "Vendor", "Rosa", /Aling Rosa/);
  await page.getByLabel("Description for line 1").fill("Pantry restock");
  await pick(page, "Account for line 1", "6150", /Office Supplies/);
  await page.getByLabel("Rate for line 1").fill("1850");
  // Non-VAT supplier: no input VAT.
  await expect(page.getByText(/is not VAT-registered/)).toBeVisible();
  await expect(page.getByTestId("document-total")).toHaveText("₱1,850.00");
  await page.getByRole("button", { name: "Save and post" }).click();
  await expect(page.getByRole("heading", { name: /^EXP-\d{5}$/ })).toBeVisible();

  // A 1×1 PNG receipt goes to the private bucket and shows as a signed link.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
  await page.getByLabel("Attach files").setInputFiles({ name: "receipt-pantry.png", mimeType: "image/png", buffer: png });
  const link = page.getByRole("link", { name: "receipt-pantry.png" });
  await expect(link).toBeVisible();
  const file = await page.request.get((await link.getAttribute("href"))!);
  expect(file.status()).toBe(200);
});
