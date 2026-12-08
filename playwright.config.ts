import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests of the web app in every browser engine and on phones and tablets:
 * Chromium (Chrome, Edge, Android), Firefox, and WebKit (Safari on Mac, iPhone and iPad).
 *
 * By default they run against a local build (`vite preview`) with the server API mocked, so they
 * need no model, key or voice server. With E2E_BASE_URL set, they run against that deployment
 * instead, and the live checks (e2e/live.spec.ts) also hit the real server.
 */
const live = process.env.E2E_BASE_URL;
const PORT = 4173;

export default defineConfig({
  testDir: "e2e",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: live ?? `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // Mocked API calls must reach page.route(), not the app's service worker (tested on its own).
    serviceWorkers: "block",
    locale: "es-AR",
  },
  projects: [
    { name: "chrome", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "safari", use: { ...devices["Desktop Safari"] } },
    { name: "android", use: { ...devices["Pixel 7"] } },
    { name: "iphone", use: { ...devices["iPhone 15"] } },
    { name: "iphone-se", use: { ...devices["iPhone SE"] } },
    { name: "ipad", use: { ...devices["iPad Pro 11"] } },
  ],
  webServer: live
    ? undefined
    : {
        command: `npm run build && npx vite preview --config e2e/preview.config.ts --port ${PORT} --strictPort`,
        url: `http://localhost:${PORT}`,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
