import { defineConfig } from '@playwright/test'

// Browser end-to-end tests. They run against an app started with LOCAL settings only (see e2e/README.md): never
// against production. Uses the installed Google Chrome, so no browser download is needed.
export default defineConfig({
  testDir: '.',
  outputDir: './results',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  workers: 1, // one shared synthetic agency; tests that change data run in order
  reporter: [['list']],
  use: { baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000', channel: 'chrome', headless: true, screenshot: 'only-on-failure', navigationTimeout: 90_000 },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 860 } } },
    { name: 'phone', use: { viewport: { width: 375, height: 760 }, isMobile: true, hasTouch: true } },
  ],
})
