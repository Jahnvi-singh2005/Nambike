// Minimal Playwright config for nambike_v2.html: a single static file, no dev server/build step.
// Tests open it directly via file:// so no webServer is needed.
// @ts-check
const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  testMatch: '*.spec.js', // excludes tests/unit/*.test.js, which run separately under node --test
  testIgnore: 'e2e_backend.spec.js', // its own config/script (playwright.e2e.config.js, npm run test:e2e) --
  // it starts a real backend+fake-upstream per test and doesn't need to run once per viewport project.
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // One retry always on: a few tests assert on Kiran's enter/leave timing, which this suite has seen get
  // spuriously flaky under heavy parallelism (many Chromium instances contending for the same machine),
  // not from a real bug -- see tests/README.md. A real failure still fails after a retry; this just
  // absorbs a timing hiccup instead of reporting a false negative.
  retries: 1,
  // Capped rather than left at Playwright's CPU-count default: this suite spawns a full Chromium per
  // worker per project, and more than ~3 at once on a modest machine is where the timing flakiness above
  // starts showing up. Override with --workers=N for a faster but less reliable run.
  workers: process.env.CI ? undefined : 3,
  reporter: [['list']],
  timeout: 30000,
  use: {
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: '1366x768',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 } },
    },
    {
      name: '1280x720',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 } },
    },
    {
      name: '1366x768-reduced-motion',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' },
    },
    {
      name: '1280x720-reduced-motion',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' },
    },
  ],
});
