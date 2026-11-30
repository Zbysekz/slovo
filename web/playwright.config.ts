// Browser tests against the production build (vite preview). The game data comes from
// e2e/fixtures.ts through request interception, so no generator output is needed.
import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;

export default defineConfig({
  testDir: "e2e",
  // e2e/*.test.ts are vitest tests of the fixture builder, not browser tests.
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? "list" : "html",
  use: { baseURL: `http://localhost:${String(PORT)}` },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // Built without Supabase settings, so the app runs in local-only mode.
    command: "npm run build && npm run preview",
    url: `http://localhost:${String(PORT)}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "", VITE_TURNSTILE_SITE_KEY: "" },
  },
});
