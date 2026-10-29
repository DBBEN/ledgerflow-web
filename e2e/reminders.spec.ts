import { expect, test } from "@playwright/test";

// The owner sets when reminders go out, then sends one by hand from an unpaid invoice; it
// arrives in the local inbox with the invoice attached.

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

test("owner sets reminder days and reminds a customer about an invoice", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("owner@ledgerflow.test");
  await page.getByRole("textbox", { name: "Password" }).fill("LedgerFlow-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/o\/[a-z-]+\/dashboard$/);

  await page.goto("/o/bayani-trading/settings/reminders");
  await expect(page.getByText("Email customers about unpaid invoices")).toBeVisible();
  const onDue = page.getByRole("checkbox", { name: "On the due date" });
  const wasChecked = (await onDue.getAttribute("data-state")) === "checked";
  await page.getByText("On the due date").click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Reminder settings saved")).toBeVisible();
  await page.reload();
  await expect(onDue).toHaveAttribute("data-state", wasChecked ? "unchecked" : "checked");

  await page.goto("/o/bayani-trading/sales/invoices?status=unpaid");
  await page.getByRole("link", { name: /^INV-\d{5}$/ }).first().click();
  const number = (await page.getByRole("heading", { name: /^INV-\d{5}$/ }).textContent())!;
  await page.getByRole("button", { name: "Send reminder" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Send a payment reminder" })).toBeVisible();
  await expect(dialog.getByLabel("Message")).toHaveValue(/friendly reminder that invoice/);
  await dialog.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Email sent")).toBeVisible();

  const search = await page.request.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`subject:"invoice ${number}"`)}`);
  const found = (await search.json()) as { messages: { Subject: string; Attachments: number }[] };
  expect(found.messages.some((m) => /^(Reminder|Overdue): invoice/.test(m.Subject) && m.Attachments === 1)).toBe(true);
});
