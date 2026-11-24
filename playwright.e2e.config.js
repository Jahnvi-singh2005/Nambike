// Config for tests/e2e_backend.spec.js only: the real backend (backend/server.js) serves the page itself
// over http://, so there's nothing viewport-specific to check -- one project, not four.
// @ts-check
const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  testMatch: 'e2e_backend.spec.js',
  fullyParallel: false, // each test starts its own backend+fake-upstream pair; keep them from colliding
  retries: 1,
  workers: 1,
  reporter: [['list']],
  timeout: 30000,
  use: {
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
    viewport: { width: 1366, height: 768 },
  },
});
