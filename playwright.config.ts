import { defineConfig } from "@playwright/test";

const isCI = Boolean(process.env.CI);
const baseURL = isCI ? "http://127.0.0.1:4173" : "http://127.0.0.1:5173";

export default defineConfig({
  testDir: "./e2e",
  timeout: 45000,
  expect: { timeout: 10000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    launchOptions: { args: ["--use-angle=swiftshader", "--enable-webgl"] },
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: isCI
      ? "pnpm preview --host 127.0.0.1 --port 4173"
      : "pnpm dev --host 127.0.0.1",
    url: baseURL,
    reuseExistingServer: true,
    timeout: 30000,
  },
});
