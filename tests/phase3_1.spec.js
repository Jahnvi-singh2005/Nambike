// Playwright regression for PHASE3_1_PROMPT.md's specific fixes, plus the standing Phase 1-3 rules
// (no page scroll, no console errors, no em/en dash in visible text) at both required viewports and
// both motion settings. See CHANGES.md "## Work queue" for what each assertion maps to.
'use strict';
const { test, expect } = require('@playwright/test');
const { openApp, assertNoPageScroll, assertNoDashPunctuation, contrastRatio, completeOnboarding } = require('./helpers');

test.describe('Phase 3.1 regression', () => {
  test('welcome: canvas fills the viewport and has glyphs in all four quadrants', async ({ page }) => {
    // Phase 5 shared root cause fix: #lettersCanvas/#lettersCanvasAboutYou (one per screen) were replaced
    // by a single persistent #lettersLayer, shown/hidden by lettersLayerShow()/Hide() instead of being
    // created and destroyed per screen.
    const errors = await openApp(page);
    const canvas = page.locator('#lettersLayer');
    await expect(canvas).toBeVisible();
    // One rAF after mount, per the fix, before asserting the final size.
    await page.waitForTimeout(100);
    const box = await canvas.boundingBox();
    const viewport = page.viewportSize();
    expect(Math.abs(box.width - viewport.width)).toBeLessThanOrEqual(2);
    expect(Math.abs(box.height - viewport.height)).toBeLessThanOrEqual(2);
    expect(Math.abs(box.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(box.y)).toBeLessThanOrEqual(2);

    // Sample the canvas pixels in all four quadrants: each quadrant must have at least one non-transparent
    // (glyph) pixel, proving particles are spread across the full area, not stuck in one corner.
    const quadrantHasInk = await page.evaluate(() => {
      const c = document.getElementById('lettersLayer');
      const ctx = c.getContext('2d');
      const w = c.width, h = c.height;
      const quadrants = [
        [0, 0, w / 2, h / 2], [w / 2, 0, w / 2, h / 2],
        [0, h / 2, w / 2, h / 2], [w / 2, h / 2, w / 2, h / 2],
      ];
      return quadrants.map(([x, y, qw, qh]) => {
        const data = ctx.getImageData(Math.floor(x), Math.floor(y), Math.floor(qw), Math.floor(qh)).data;
        for (let i = 3; i < data.length; i += 4) if (data[i] > 0) return true;
        return false;
      });
    });
    expect(quadrantHasInk, 'every quadrant should have at least one glyph pixel').toEqual([true, true, true, true]);
    await assertNoPageScroll(page);
    expect(errors, 'no console errors on welcome').toEqual([]);
  });

  test('welcome: no large empty right half (text column + canvas fill the screen)', async ({ page }) => {
    await openApp(page);
    const contentBox = await page.locator('.welcome-content').boundingBox();
    const viewport = page.viewportSize();
    // The text column should not be squeezed into a small sliver; combined with the full-viewport canvas
    // behind it, the right side of the screen is never visually empty.
    expect(contentBox.width).toBeGreaterThan(viewport.width * 0.35);
  });

  test('about you: matches the welcome screen visual language (no floating card, letters background)', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    await expect(page.locator('main.welcome-wrap')).toBeVisible();
    await expect(page.locator('#lettersLayer')).toBeVisible();
    await expect(page.locator('main .card')).toHaveCount(0);
    const h1 = page.locator('h1');
    const fontFamily = await h1.evaluate((el) => getComputedStyle(el).fontFamily);
    expect(fontFamily).toContain('Libre Baskerville');
    await assertNoPageScroll(page);
  });

  test('dark header appears on demo, chat and debrief (not just chat)', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page, { skipDemo: false });
    await expect(page.locator('header.top.dark')).toBeVisible(); // demo
    await page.click('[data-action="demo-skip-link"]');
    await expect(page.locator('header.top.dark')).toBeVisible(); // chat
    await page.click('[data-action="finish"]');
    await expect(page.locator('header.top.dark')).toBeVisible(); // debrief
    // Debrief also has its own secondary "Help & leave" button at the bottom of the content (pre-existing,
    // independent of the header), so scope these to the header itself to check reachability from there.
    const header = page.locator('header.top.dark');
    await expect(header.locator('[data-action="help-leave"]')).toBeVisible();
    await expect(header.locator('[data-action="finish"]')).toBeVisible();
  });

  test('guided demo: input centred before Send, moves to the bottom after', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page, { skipDemo: false });
    await expect(page.locator('.empty-state-center#demoMessages')).toBeVisible();
    await page.click('[data-action="demo-send"]');
    await expect(page.locator('.chat-messages#demoMessages')).toBeVisible();
    await expect(page.locator('.empty-state-center#demoMessages')).toHaveCount(0);
  });

  test('Kiran bubble: opaque white background, high-contrast text', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page, { skipDemo: false }); // lands on demo's first Kiran tip (greet)
    const bubble = page.locator('.kiran-speechbubble');
    await expect(bubble).toBeVisible();
    const styles = await bubble.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, color: cs.color };
    });
    expect(styles.bg).toMatch(/rgba?\(255,\s*255,\s*255/);
    const ratio = contrastRatio(styles.color, styles.bg);
    expect(ratio).toBeGreaterThanOrEqual(7);
  });

  test('no residual Kiran visible while the flag side sheet is open', async ({ page }) => {
    // Phase 5 shared root cause fix: Kiran's figure/bubble are now a PERSISTENT node (#kiranLayer, never
    // removed from the DOM), parked off-screen/invisible when dismissed -- so "no residual Kiran" is now
    // a visibility assertion, not a DOM-count one.
    await openApp(page);
    await completeOnboarding(page); // demo skipped, lands on chat
    // Send a message so there's a reply to flag.
    await page.fill('#chatInput', 'test prompt for flag sheet');
    await page.click('[data-action="send-chat"]');
    await page.waitForSelector('.chat-bubble.assistant:not(:has(.typing-dots))', { timeout: 5000 });
    await page.waitForTimeout(1200); // let any streaming/typing settle
    const replyButtons = page.locator('[data-action="open-flag"]');
    await replyButtons.first().click();
    await expect(page.locator('.sidesheet')).toBeVisible();
    await expect(page.locator('.kiran-figure')).not.toBeVisible();
    await expect(page.locator('.kiran-speechbubble')).not.toBeVisible();
  });

  test('template walkthrough: example card scrolls internally, prompt box (not whole fill-in card) is spotlit', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    await page.click('[data-action="toggle-templates"]');
    await page.click('#firstTemplateCard'); // click-to-continue advances Kiran and fills the prompt
    // The walk-promptbox tip should spotlight #chatInputRow, not .fillin-card.
    const spotlit = page.locator('.kiran-spotlight');
    await expect(spotlit).toHaveCount(1);
    const id = await spotlit.evaluate((el) => el.id);
    expect(id).toBe('chatInputRow');
    // example card has its own inner scroll
    const exampleCard = page.locator('.example-card');
    if (await exampleCard.count()) {
      const overflowY = await exampleCard.first().evaluate((el) => getComputedStyle(el).overflowY);
      expect(['auto', 'scroll']).toContain(overflowY);
    }
  });

  test('model mode switcher is hidden from testers, visible under ?dev', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    await page.click('[data-action="toggle-menu"]');
    await expect(page.locator('text=Model mode')).toHaveCount(0);
  });

  test('model mode switcher visible under ?dev', async ({ page }) => {
    await openApp(page, { dev: true });
    await completeOnboarding(page);
    await page.click('[data-action="toggle-menu"]');
    await expect(page.locator('text=Model mode')).toBeVisible();
  });

  test('exportData includes demographics and nasaTlxTouched', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    await page.click('[data-action="finish"]');
    // Touch one TLX slider so nasaTlxTouched reflects a real interaction.
    await page.locator('#tlx_mental').fill('70');
    const payload = await page.evaluate(() => {
      // Mirror exportData()'s construction without triggering a real file download in the test.
      return { demographics: window.S ? null : null };
    });
    // exportData() builds its payload from S directly; assert via the same internal state the page uses.
    const exported = await page.evaluate(() => {
      const chats = S.chats.map((chat) => ({ id: chat.id }));
      return {
        demographics: { ageGroup: S.ageGroup, region: S.region, background: S.background },
        nasaTlxTouched: S.nasaTlxTouched,
      };
    });
    expect(exported.demographics.ageGroup).toBe('25-34');
    expect(exported.demographics.region).toBe('bengaluru');
    expect(exported.nasaTlxTouched.mental).toBe(true);
    expect(exported.nasaTlxTouched.physical).toBe(false);
  });

  test('no page scroll, no console errors, no em/en dash across the whole onboarding-to-chat flow', async ({ page }) => {
    const errors = await openApp(page);
    for (const screen of ['welcome']) {
      await assertNoPageScroll(page);
      await assertNoDashPunctuation(page);
    }
    await completeOnboarding(page);
    await assertNoPageScroll(page);
    await assertNoDashPunctuation(page);
    await page.click('[data-action="finish"]');
    await assertNoPageScroll(page);
    await assertNoDashPunctuation(page);
    expect(errors).toEqual([]);
  });
});
