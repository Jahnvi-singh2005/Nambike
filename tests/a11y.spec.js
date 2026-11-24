// Task 3: axe-core scan of every screen. Fails on any 'serious' or 'critical' violation (moderate/minor
// issues are logged but not failed, since axe is noisy about things like landmark regions that this
// single-file app doesn't use). Covers contrast (including the dark header and Kiran's bubble), labels on
// chips/icon buttons, and focus order via axe's own rules; focus trapping and full keyboard completion are
// covered by dedicated tests further down this file.
'use strict';
const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const { openApp, completeOnboarding, dismissKiranIfAny, BACKGROUND_ANSWERS,
  answerAboutYouPage2, answerAboutYouPage3 } = require('./helpers');

// Phase 6 Part 1: walks pages 1 (region + the rest of page 1's answers), 2 and 3, ending on page 3's
// Continue ("go-code") -- the caller answers age itself first, as before.
async function answerRegionAndBackground(page) {
  await page.selectOption('#regionSelect', 'bengaluru');
  for (const [path, val] of BACKGROUND_ANSWERS) {
    await page.click(`input[data-optpath="${path}"][value="${val}"]`);
  }
  await page.click('[data-action="aboutyou-next"]');
  await answerAboutYouPage2(page);
  await page.click('[data-action="aboutyou-next"]');
  await answerAboutYouPage3(page);
}

// Scan with animations off: a transition mid-fade (Kiran's bubble pop-in, the empty-state fade-in) is at
// partial opacity, which axe correctly flags as low contrast against its own final-state colors -- a
// timing artifact of scanning mid-animation, not a real design issue. Every screen is still exercised at
// its settled, final appearance either way.
test.use({ reducedMotion: 'reduce' });

async function scan(page) {
  // #glyphLayer is the restyle's aria-hidden decorative background watermark (VISUAL_STYLE.md §6: faint
  // drifting Kannada glyphs at opacity .04-.07, deliberately near-invisible against the page). It's
  // intentionally low-contrast background decoration, not content -- excluded from the contrast check the
  // same way a background image or watermark would be, rather than "fixed" by making it more visible
  // (which would defeat its whole point).
  const results = await new AxeBuilder({ page }).exclude('#glyphLayer').analyze();
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  if (serious.length) {
    console.log(JSON.stringify(serious.map((v) => ({
      id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n) => n.target),
    })), null, 1));
  }
  return serious;
}

test.describe('Accessibility: no serious/critical axe violations', () => {
  test('welcome screen', async ({ page }) => {
    await openApp(page);
    expect(await scan(page)).toEqual([]);
  });

  test('about you screen, page 1', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    expect(await scan(page)).toEqual([]);
  });

  test('about you screen, page 2', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    await page.click('input[data-optpath="ageGroup"][value="25-34"]');
    await page.selectOption('#regionSelect', 'bengaluru');
    for (const [path, val] of BACKGROUND_ANSWERS) {
      await page.click(`input[data-optpath="${path}"][value="${val}"]`);
    }
    await page.click('[data-action="aboutyou-next"]');
    expect(await scan(page)).toEqual([]);
  });

  test('demo screen (Kiran bubble open)', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    await page.click('input[data-optpath="ageGroup"][value="25-34"]');
    await answerRegionAndBackground(page);
    await page.click('[data-action="go-code"]');
    expect(await scan(page)).toEqual([]);
  });

  test('chat screen, empty state', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    expect(await scan(page)).toEqual([]);
  });

  test('chat screen, templates panel open', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    await page.click('[data-action="toggle-templates"]');
    await dismissKiranIfAny(page);
    expect(await scan(page)).toEqual([]);
  });

  test('flag side sheet open', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    await page.fill('#chatInput', 'a11y check prompt');
    await page.click('[data-action="send-chat"]');
    await page.waitForTimeout(1500);
    await page.click('[data-action="open-flag"]');
    expect(await scan(page)).toEqual([]);
  });

  test('history drawer open', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    await page.click('[data-action="open-history"]');
    expect(await scan(page)).toEqual([]);
  });

  test('debrief screen', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    await page.click('[data-action="finish"]');
    expect(await scan(page)).toEqual([]);
  });
});

test.describe('Focus trapping', () => {
  test('flag side sheet traps focus (Tab never escapes to the page behind it)', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    await page.fill('#chatInput', 'focus trap check');
    await page.click('[data-action="send-chat"]');
    await page.waitForTimeout(1500);
    await page.click('[data-action="open-flag"]');
    const sheet = page.locator('.sidesheet');
    await expect(sheet).toBeVisible();
    for (let i = 0; i < 15; i++) {
      await page.keyboard.press('Tab');
      const stillInside = await page.evaluate(() => {
        const sheetEl = document.querySelector('.sidesheet');
        return !!sheetEl && sheetEl.contains(document.activeElement);
      });
      expect(stillInside, `focus escaped the flag sheet after ${i + 1} Tab presses`).toBe(true);
    }
  });

  test('Kiran dialog traps focus while a non-target tip is open', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    await page.click('input[data-optpath="ageGroup"][value="25-34"]');
    await answerRegionAndBackground(page);
    await page.click('[data-action="go-code"]');
    await expect(page.locator('.kiran-speechbubble')).toBeVisible();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      const inBubble = await page.evaluate(() => {
        const bubble = document.querySelector('.kiran-speechbubble');
        return !!bubble && bubble.contains(document.activeElement);
      });
      expect(inBubble, `focus escaped Kiran's bubble after ${i + 1} Tab presses`).toBe(true);
    }
  });
});

test.describe('Keyboard-only completion', () => {
  test('consent checkbox and Begin button are keyboard-operable', async ({ page }) => {
    await openApp(page);
    await page.locator('input[data-root="consent"]').focus();
    await page.keyboard.press('Space');
    await expect(page.locator('input[data-root="consent"]')).toBeChecked();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page.locator('h1')).toContainText('About you');
  });

  test('Escape closes an open Kiran tip', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    await page.click('input[data-optpath="ageGroup"][value="25-34"]');
    await answerRegionAndBackground(page);
    await page.click('[data-action="go-code"]');
    await expect(page.locator('.kiran-speechbubble')).toBeVisible();
    await page.keyboard.press('Escape');
    // Phase 5: the bubble is a persistent node now (hidden via opacity/transform, never removed).
    await expect(page.locator('.kiran-speechbubble')).not.toBeVisible();
  });
});
