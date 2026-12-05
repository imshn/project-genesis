import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  use: {
    baseURL: 'http://localhost:4173',
    // Uses an installed Chrome when Playwright's bundled browser is unavailable.
    ...(process.env.PW_CHROME_PATH ? { launchOptions: { executablePath: process.env.PW_CHROME_PATH, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } } : {}),
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: 'pnpm vite build && pnpm vite preview --port 4173 --strictPort',
    port: 4173,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
