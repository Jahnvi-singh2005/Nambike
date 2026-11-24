// Task 8: Kannada UI readiness checks that need a real browser (STRINGS key parity itself is a Node
// unit test in tests/unit/strings.test.js).
'use strict';
const { test, expect } = require('@playwright/test');
const { openApp, assertNoPageScroll, completeOnboarding } = require('./helpers');

test.describe('Kannada UI readiness', () => {
  test('EN/KN locale toggle is hidden while STRINGS_KN has 0% coverage', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('[data-action="toggle-locale"]')).toHaveCount(0);
    await completeOnboarding(page);
    await expect(page.locator('[data-action="toggle-locale"]')).toHaveCount(0);
  });

  test('?pseudo mode (40% longer strings) still fits the screen with no page scroll', async ({ page }) => {
    await openApp(page, { query: 'pseudo=1' });
    await assertNoPageScroll(page);
    await completeOnboarding(page);
    await assertNoPageScroll(page);
  });

  test('?pseudo visibly lengthens a known string', async ({ page }) => {
    await openApp(page, { query: 'pseudo=1' });
    const text = await page.locator('h1').first().innerText();
    expect(text.length).toBeGreaterThan('Help us find what AI misses about Kannada.'.length);
  });
});
