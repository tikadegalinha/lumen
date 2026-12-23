import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.mjs',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    locale: 'pt-BR',
    viewport: { width: 1366, height: 768 },
    trace: 'retain-on-failure',
  },
  webServer: { command: 'node servidor.mjs', url: 'http://127.0.0.1:4173/', reuseExistingServer: !process.env.CI },
});
