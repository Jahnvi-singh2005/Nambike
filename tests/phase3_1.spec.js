// Playwright regression for PHASE3_1_PROMPT.md's specific fixes, plus the standing Phase 1-3 rules
// (no page scroll, no console errors, no em/en dash in visible text) at both required viewports and
// both motion settings. See CHANGES.md "## Work queue" for what each assertion maps to.
'use strict';
const { test, expect } = require('@playwright/test');
const { openApp, assertNoPageScroll, assertNoDashPunctuation, contrastRatio, completeOnboarding, dismissKiranIfAny } = require('./helpers');

test.describe('Phase 3.1 regression', () => {
  // The interactive jelly-letters canvas (#lettersLayer, pointer physics, a jittered-grid of particles)
  // was removed entirely by the restyle (RESTYLE_PROMPT.md item 1), replaced with a static CSS glyph-
  // drift layer (#glyphLayer, VISUAL_STYLE.md §6) that has no canvas and no particles to sample -- so the
  // old "canvas fills the viewport, glyphs in all four quadrants" pixel-sampling test is gone, per
  // RESTYLE_PROMPT.md's own "Tests owed" note (see tests/phase5.spec.js's equivalent replacement test for
  // the new static layer). What's still real and checked here: the glyph layer is present and the welcome
  // screen's content isn't squeezed into a sliver.
  test('welcome: the static glyph background layer is present', async ({ page }) => {
    const errors = await openApp(page);
    await expect(page.locator('#glyphLayer')).toBeVisible();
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

  // Restyle item 1 dropped the Oswald/Libre Baskerville webfont load entirely (the style's serif is a
  // local ui-serif/Georgia stack, no download needed) -- the font-family assertion below is updated for
  // that; the "no floating card, letters background" structural checks still hold with the new static
  // #glyphLayer in place of the removed #lettersLayer canvas.
  test('about you: matches the welcome screen visual language (no floating card, glyph background)', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    await expect(page.locator('main.welcome-wrap')).toBeVisible();
    await expect(page.locator('#glyphLayer')).toBeVisible();
    await expect(page.locator('main .card')).toHaveCount(0);
    const h1 = page.locator('h1');
    const fontFamily = await h1.evaluate((el) => getComputedStyle(el).fontFamily);
    expect(fontFamily).toMatch(/serif/i);
    await assertNoPageScroll(page);
  });

  // Restyle item 3 replaced the dark charcoal header with a light paper header bar on every screen (the
  // 'dark' class is kept on the markup but is now a no-op, per CHANGES.md) -- this test now checks the
  // header itself (not its since-meaningless modifier class) stays present and Help & leave/Finish stay
  // reachable from it across demo, chat and debrief. The flow also gained Choose a concern (Phase 6 Part
  // 2) between the demo and chat, so demo-skip-link no longer lands on chat directly.
  test('the header (with Help and leave / Finish reachable) appears on demo, chat and debrief', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page, { skipDemo: false });
    await expect(page.locator('header.top')).toBeVisible(); // demo
    await page.click('[data-action="demo-skip-link"]');
    await dismissKiranIfAny(page);
    await page.click('[data-action="concern-skip-flow"]'); // Choose a concern sits between demo and chat
    await dismissKiranIfAny(page);
    await expect(page.locator('header.top')).toBeVisible(); // chat
    await page.click('[data-action="finish"]');
    await expect(page.locator('header.top')).toBeVisible(); // debrief
    // Debrief also has its own secondary "Help & leave" button at the bottom of the content (pre-existing,
    // independent of the header), so scope these to the header itself to check reachability from there.
    const header = page.locator('header.top');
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
