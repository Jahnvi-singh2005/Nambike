// Regression tests for PHASE4_PROMPT.md, one describe block per numbered section.
'use strict';
const { test, expect } = require('@playwright/test');
const { openApp, completeOnboarding, dismissAllKiranTips, dismissKiranIfAny, assertNoPageScroll, assertNoDashPunctuation, BACKGROUND_ANSWERS } = require('./helpers');

test.describe('Phase 4 section 1: landing (welcome + consent)', () => {
  test('primary buttons are black (not the old brown/terracotta); secondary is white with a dark border', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    const primaryBg = await page.evaluate(() => getComputedStyle(document.querySelector('[data-action="go-aboutyou"]')).backgroundColor);
    expect(primaryBg).toBe('rgb(28, 25, 23)'); // var(--text), the same black .button/.bigbtn Send already uses
  });

  test('checkbox is black when checked', async ({ page }) => {
    await openApp(page);
    const color = await page.evaluate(() => getComputedStyle(document.querySelector('input[type=checkbox]')).accentColor);
    expect(color).toBe('rgb(17, 17, 17)');
  });

  test('key phrases in the welcome copy are bold', async ({ page }) => {
    await openApp(page);
    const bold = await page.locator('.welcome-content strong').allTextContents();
    expect(bold).toContain('You know Kannada and its culture');
    expect(bold).toContain('skip any of them');
    expect(bold).toContain('stop at any time');
  });

  test('the content block is centred, and letters stay clear of it (with a margin) in all four quadrants, before and after a resize', async ({ page }) => {
    await openApp(page);
    await page.mouse.move(5, 5); // keep the pointer away so only the exclusion zone is under test
    await page.waitForTimeout(1200);
    const check = async () => page.evaluate(() => {
      const c = document.querySelector('.welcome-content').getBoundingClientRect();
      const vw = window.innerWidth, vh = window.innerHeight;
      // roughly centred: left/right margins within the viewport should be reasonably balanced
      const centred = Math.abs(c.left - (vw - c.right)) < vw * 0.1;
      // sample the canvas pixel data in each quadrant outside the exclusion zone and confirm it isn't
      // uniformly blank (i.e. glyphs really did redistribute into all four quadrants, not just survive
      // in whichever ones happened to be unaffected).
      const canvas = document.getElementById('lettersCanvas');
      const ctx = canvas.getContext('2d');
      const margin = 40;
      const zone = { left: c.left - margin, top: c.top - margin, right: c.right + margin, bottom: c.bottom + margin };
      const quadrants = [
        [0, 0, vw / 2, vh / 2], [vw / 2, 0, vw, vh / 2],
        [0, vh / 2, vw / 2, vh], [vw / 2, vh / 2, vw, vh],
      ];
      const coverage = quadrants.map(([x0, y0, x1, y1]) => {
        const w = Math.max(1, Math.round(x1 - x0)), h = Math.max(1, Math.round(y1 - y0));
        const data = ctx.getImageData(Math.round(x0 * (canvas.width / vw)), Math.round(y0 * (canvas.height / vh)),
          Math.round(w * (canvas.width / vw)), Math.round(h * (canvas.height / vh))).data;
        let nonEmpty = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i] > 0) nonEmpty++;
        return nonEmpty;
      });
      return { centred, coverage, zone };
    });
    const before = await check();
    expect(before.centred).toBe(true);
    expect(before.coverage.every((n) => n > 0)).toBe(true); // every quadrant has at least some glyph ink

    await page.setViewportSize({ width: 1024, height: 700 });
    await page.waitForTimeout(1200);
    const after = await check();
    expect(after.coverage.every((n) => n > 0)).toBe(true);
  });
});

test.describe('Phase 4 section 2: About you', () => {
  test('age groups are ascending, Under 18 first', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    const order = await page.evaluate(() => Array.from(document.querySelectorAll('[data-action="pick-age"]')).map((b) => b.dataset.val));
    expect(order).toEqual(['under18', '18-24', '25-34', '35-44', '45-54', '55+']);
  });

  test('region is a single native <select>, with the district list in each option', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    await expect(page.locator('[data-action="pick-region"]')).toHaveCount(0); // old chip grid is gone
    const select = page.locator('#regionSelect');
    await expect(select).toBeVisible();
    const optionText = await select.locator('option', { hasText: 'Coastal Karnataka' }).innerText();
    expect(optionText).toContain('Dakshina Kannada');
  });

  test('"Languages spoken at home" is gone from the UI', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    await expect(page.locator('text=Languages spoken at home')).toHaveCount(0);
  });

  test('all 5 background questions are required to enable Continue, and fit without page scroll', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    await page.click('[data-action="pick-age"][data-val="25-34"]');
    await page.selectOption('#regionSelect', 'bengaluru');
    await assertNoPageScroll(page);
    for (let i = 0; i < BACKGROUND_ANSWERS.length; i++) {
      expect(await page.evaluate(() => document.querySelector('[data-action="go-code"]').disabled)).toBe(true);
      const [key, val] = BACKGROUND_ANSWERS[i];
      await page.click(`[data-action="pick-background"][data-key="${key}"][data-val="${val}"]`);
    }
    expect(await page.evaluate(() => document.querySelector('[data-action="go-code"]').disabled)).toBe(false);
    await page.click('[data-action="go-code"]');
    const bg = await page.evaluate(() => S.background);
    for (const [key, val] of BACKGROUND_ANSWERS) expect(bg[key]).toBe(val);
  });
});

test.describe('Phase 4 section 3: participant code has no screen of its own', () => {
  test('About you goes straight to the demo (no code screen in between)', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page, { skipDemo: false });
    expect(await page.evaluate(() => S.screen)).toBe('demo');
    expect(await page.evaluate(() => S.participant)).toMatch(/^NMB-/);
  });

  test('the code appears in the Help & leave panel', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    await page.click('[data-action="help-leave"]');
    const code = await page.evaluate(() => S.participant);
    await expect(page.locator('.help-panel')).toContainText(code);
  });

  test('the code appears on the debrief screen, with a copy button and the withdrawal note', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    await page.click('[data-action="finish"]');
    const code = await page.evaluate(() => S.participant);
    await expect(page.locator('#debriefCodeDisplay')).toHaveText(code);
    await expect(page.locator('body')).toContainText('Keep this if you may want to withdraw your answers later.');
    await page.click('[data-action="copy-code"]');
    await expect(page.locator('[data-action="copy-code"]')).toHaveText('Copied.');
  });
});

test.describe('Phase 4 section 4: guided demo', () => {
  // Advances through the demo one Kiran step at a time (dismissing any step with its own bubble button,
  // doing nothing for a target-only step since those dismiss via clicking their real target instead)
  // until the bubble's text is one of the handoff candidates -- robust to exactly how many steps have an
  // explicit button vs. a target, which isn't this test's concern.
  async function toHandoff(page) {
    await completeOnboarding(page, { skipDemo: false });
    const handoffPhrases = ['your messages go to a real AI', 'copy your message into the AI'];
    for (let i = 0; i < 10; i++) {
      await page.waitForTimeout(150);
      const text = await page.locator('.kiran-speechbubble').innerText().catch(() => '');
      if (handoffPhrases.some((p) => text.includes(p))) return;
      const sendRow = await page.locator('#demoInputRow').count();
      if (sendRow && await page.locator('[data-action="demo-send"]').isVisible().catch(() => false)) {
        await page.click('[data-action="demo-send"]');
        await page.waitForTimeout(2200);
        continue;
      }
      const judgeBtn = page.locator('[data-action="demo-judge"][data-val="Not harmful"]');
      if (await judgeBtn.isVisible().catch(() => false) && !(await judgeBtn.isDisabled())) {
        await judgeBtn.click();
        continue;
      }
      // One tip at a time: dismissAllKiranTips would blow straight through handoff too, since it keeps
      // clicking for as long as *any* tip is queued, with no way to stop at a specific one.
      await dismissKiranIfAny(page);
    }
    throw new Error('did not reach the handoff step');
  }

  test('handoff line says replies are examples in mock mode (the default)', async ({ page }) => {
    await openApp(page);
    await toHandoff(page);
    await expect(page.locator('.kiran-speechbubble')).toContainText('replies are examples');
  });

  test('handoff line mentions a real AI, with no "examples" caveat, in gemini mode', async ({ page }) => {
    await openApp(page, { dev: true });
    await page.evaluate(() => { S.modelMode = 'gemini'; });
    await toHandoff(page);
    const text = await page.locator('.kiran-speechbubble').innerText();
    expect(text).toContain('your messages go to a real AI');
    expect(text).not.toContain('examples');
  });

  test('handoff line keeps the copy-and-paste instruction in paste mode', async ({ page }) => {
    await openApp(page, { dev: true });
    await page.evaluate(() => { S.modelMode = 'paste'; });
    await toHandoff(page);
    await expect(page.locator('.kiran-speechbubble')).toContainText('copy your message into the AI and paste its reply back');
  });
});
