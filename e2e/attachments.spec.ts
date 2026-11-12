import { expect, test } from "@playwright/test";

// Attachments on sales documents and journals: up to 5 files of 10 MB, images, PDFs and office
// files. The test removes what it attaches so it can run again on the same seed.

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
const files = [
  { name: "po-from-customer.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") },
  { name: "delivery-photo.png", mimeType: "image/png", buffer: PNG },
  { name: "price-list.csv", mimeType: "", buffer: Buffer.from("item,price\nrice,50\n") },
  { name: "photo-2.png", mimeType: "image/png", buffer: PNG },
  { name: "photo-3.png", mimeType: "image/png", buffer: PNG },
  { name: "photo-4.png", mimeType: "image/png", buffer: PNG },
];

test("accountant attaches up to five files to an invoice and a journal", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("accountant@ledgerflow.test");
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/o\/bayani-trading\/dashboard$/);

  for (const list of ["/o/bayani-trading/sales/invoices", "/o/bayani-trading/accountant/journals"]) {
    await page.goto(list);
    await page.getByRole("table").getByRole("link").first().click();
    await expect(page.getByText(/^Attachments/)).toBeVisible();
    // Leftovers from an interrupted run.
    const leftovers = page.getByRole("button", { name: /^Remove / });
    while ((await leftovers.count()) > 0) {
      const before = await leftovers.count();
      await leftovers.first().click();
      await expect(leftovers).toHaveCount(before - 1);
    }
    await expect(page.getByText("No receipts or files attached.")).toBeVisible();

    // Six chosen: five attached (the CSV without a browser type is recognised by extension).
    await page.getByLabel("Attach files").setInputFiles(files);
    await expect(page.getByText(/at most 5 files/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Attach", exact: true })).toBeVisible({ timeout: 60_000 });
    for (const f of files.slice(0, 5)) await expect(page.getByRole("link", { name: f.name })).toBeVisible();
    await expect(page.getByRole("link", { name: "photo-4.png" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Attach", exact: true })).toBeDisabled();

    for (const f of files.slice(0, 5)) {
      await page.getByRole("button", { name: `Remove ${f.name}` }).click();
      await expect(page.getByRole("link", { name: f.name })).toHaveCount(0);
    }
    await expect(page.getByRole("button", { name: "Attach", exact: true })).toBeEnabled();
  }
});
