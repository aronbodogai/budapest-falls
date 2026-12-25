import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './test/e2e',
  fullyParallel: true,
  workers: 3,
  timeout: 290_000,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://127.0.0.1:5188',
    actionTimeout: 8000,
    navigationTimeout: 15_000,
    trace: 'retain-on-failure',
    // For machines that bring their own browser.
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: {
    command: 'npm run dev -- --mode e2e --host 127.0.0.1 --port 5188',
    url: 'http://127.0.0.1:5188/',
    reuseExistingServer: false,
    timeout: 35_000,
  },
});
