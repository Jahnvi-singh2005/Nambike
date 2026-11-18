// Regression tests for REVIEW_FIXES_PROMPT.md, written after reviewing the autonomous-queue branch.
'use strict';
const { test, expect } = require('@playwright/test');
const { openApp, dismissKiranIfAny, BACKGROUND_ANSWERS } = require('./helpers');

// Drives welcome -> about you -> code -> demo WITHOUT dismissing the demo's "greet" tip (unlike
// tests/helpers.js's completeOnboarding, which always clears it) -- these tests need that tip still open.
async function toDemoWithGreetTipOpen(page) {
  await page.check('input[data-root="consent"]');
  await page.click('[data-action="go-aboutyou"]');
  await page.click('[data-action="pick-age"][data-val="25-34"]');
  await page.selectOption('#regionSelect', 'bengaluru');
  for (const [key, val] of BACKGROUND_ANSWERS) {
    await page.click(`[data-action="pick-background"][data-key="${key}"][data-val="${val}"]`);
  }
  await page.click('[data-action="go-code"]');
  await page.click('[data-action="go-demo-from-code"]');
  await page.locator('.kiran-speechbubble').waitFor({ state: 'visible', timeout: 2000 });
}

test.describe('Review fix 1: Help & leave, Finish and Skip stay reachable while Kiran speaks', () => {
  test('Help & leave opens the help panel in one click, even with a scrim-covering Kiran tip open', async ({ page }) => {
    await openApp(page);
    await toDemoWithGreetTipOpen(page);
    // Landing on the demo shows the "greet" tip, which has no target and so renders a blanket scrim.
    await expect(page.locator('.kiran-scrim')).toBeVisible();
    await page.click('.kiran-escape-bar [data-action="help-leave"]');
    await expect(page.locator('.help-panel')).toBeVisible();
  });

  test('Skip leaves the demo in one click, even with the greet tip open', async ({ page }) => {
    await openApp(page);
    await toDemoWithGreetTipOpen(page);
    await expect(page.locator('.kiran-scrim')).toBeVisible();
    await page.click('.kiran-escape-bar [data-action="demo-skip-link"]');
    await expect(page.locator('[data-action="send-chat"]')).toBeVisible();
  });

  test('escape bar is absent once Kiran is dismissed, and absent for target-based tips', async ({ page }) => {
    await openApp(page);
    await toDemoWithGreetTipOpen(page);
    await page.click('.kiran-escape-bar [data-action="help-leave"]');
    await page.click('[data-action="close-help"]');
    await dismissKiranIfAny(page); // clears the greet tip's scrim without leaving the demo
    // the "send" step's tip has a target (#demoInputRow), so no blanket scrim and no escape bar needed
    await expect(page.locator('.kiran-escape-bar')).toHaveCount(0);
  });
});

test.describe('Review fix 2: no-target Kiran tips never cover the screen\'s primary control', () => {
  test('the demo greet tip (no target) does not overlap the prompt input row', async ({ page }) => {
    await openApp(page);
    await toDemoWithGreetTipOpen(page);
    await expect(page.locator('.kiran-speechbubble')).toBeVisible();
    const kiranBox = await page.locator('#kiranOverlay').boundingBox();
    const inputBox = await page.locator('#demoInputRow').boundingBox();
    expect(rectsOverlap(kiranBox, inputBox)).toBe(false);
  });

  test('the judge-step tip spotlights the AI reply bubble (lifted above the dim, never covered)', async ({ page }) => {
    await openApp(page);
    await toDemoWithGreetTipOpen(page);
    await dismissKiranIfAny(page); // greet
    await page.click('[data-action="demo-send"]');
    await page.waitForTimeout(1300);
    await page.waitForSelector('#demoReplyBubble');
    await expect(page.locator('.kiran-speechbubble')).toBeVisible();
    const replyBox = await page.locator('#demoReplyBubble').boundingBox();
    expect(await page.locator('#demoReplyBubble').evaluate((el) => el.classList.contains('kiran-spotlight'))).toBe(true);
    const kiranBox = await page.locator('#kiranOverlay').boundingBox();
    expect(rectsOverlap(kiranBox, replyBox)).toBe(false);
  });
});

function rectsOverlap(a, b) {
  if (!a || !b) return false;
  return !(a.x + a.width <= b.x || a.x >= b.x + b.width || a.y + a.height <= b.y || a.y >= b.y + b.height);
}

test.describe('Review fix 3: participant code screen matches the welcome/about-you visual language', () => {
  test('code screen has no leftover centred card or "Together we build Trust" tagline', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    await page.click('[data-action="pick-age"][data-val="25-34"]');
    await page.selectOption('#regionSelect', 'bengaluru');
    for (const [key, val] of BACKGROUND_ANSWERS) {
      await page.click(`[data-action="pick-background"][data-key="${key}"][data-val="${val}"]`);
    }
    await page.click('[data-action="go-code"]');
    await expect(page.locator('main.entry')).toHaveCount(0);
    await expect(page.locator('.brand-tagline')).toHaveCount(0);
    await expect(page.locator('.welcome-wrap')).toBeVisible();
  });
});
