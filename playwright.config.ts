import { defineConfig, devices } from "@playwright/test";

// E2E tests run against the local Supabase stack (`npx supabase start`) with seed data, and
// a Next.js dev server started here.
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  // Specs share the seeded database and one dev server; parallel workers race sign-ins and
  // first-time route compiles.
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  // The dev server compiles routes and server actions on first use, which can exceed 5s.
  expect: { timeout: 15_000 },
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "npm run dev",
        url: "http://localhost:3000/login",
        reuseExistingServer: true,
        timeout: 120_000,
      },
});
