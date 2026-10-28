import { expect, test } from "@playwright/test";

// Runs without a database: signed-out visitors are sent to sign in.
test("signed-out visitors are redirected to sign in", async ({ page }) => {
  await page.goto("/o/some-org/dashboard");
  await expect(page).toHaveURL(/\/login\?next=%2Fo%2Fsome-org%2Fdashboard/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Email link" })).toBeVisible();
});

test("sign-up form validates before submitting", async ({ page }) => {
  await page.goto("/signup");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Enter your name")).toBeVisible();
  await expect(page.getByText("Enter a valid email address")).toBeVisible();
});
