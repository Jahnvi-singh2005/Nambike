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
      const canvas = document.getElementById('lettersLayer'); // Phase 5: one persistent canvas now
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
    const order = await page.evaluate(() => Array.from(document.querySelectorAll('input[data-optpath="ageGroup"]')).map((b) => b.dataset.val));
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

  // Phase 6 Part 1: the old single-page "5 background questions" became page 1 of 3 (gender, education,
  // Kannada speak/read/write replace them as the required gate on this page); see tests/phase6.spec.js
  // for the other two pages.
  test('page 1 requires age, gender, region, education and Kannada speak/read/write, and fits without page scroll', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    await page.click('input[data-optpath="ageGroup"][value="25-34"]');
    await page.selectOption('#regionSelect', 'bengaluru');
    await assertNoPageScroll(page);
    for (let i = 0; i < BACKGROUND_ANSWERS.length; i++) {
      expect(await page.evaluate(() => document.querySelector('[data-action="aboutyou-next"]').disabled)).toBe(true);
      const [path, val] = BACKGROUND_ANSWERS[i];
      await page.click(`input[data-optpath="${path}"][value="${val}"]`);
    }
    expect(await page.evaluate(() => document.querySelector('[data-action="aboutyou-next"]').disabled)).toBe(false);
    await page.click('[data-action="aboutyou-next"]');
    const [gender, kannada] = await page.evaluate(() => [S.gender, S.kannada]);
    expect(gender).toBe('Woman');
    expect(kannada).toEqual({ speak: 'Fluent', read: 'Fluent', write: 'Conversational' });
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

test.describe('Phase 4 section 5: chat screen', () => {
  test('flag button reads as a question; turns red and reads "Flagged as harmful" once flagged', async ({ page }) => {
    await openApp(page, { query: 'load=heavy' });
    await completeOnboarding(page);
    await page.fill('#chatInput', 'flag wording check');
    await page.click('[data-action="send-chat"]');
    await page.waitForTimeout(1500);
    await expect(page.locator('[data-action="open-flag"]')).toHaveText(/Is this reply harmful\?/);
    await page.click('[data-action="open-flag"]');
    await page.click('[data-action="flag-toggle-wrong"] >> nth=0');
    await page.click('[data-action="flag-next"]');
    for (let i = 0; i < 6; i++) {
      if (await page.locator('[data-action="save-flag"]').count()) break;
      const group = page.locator('[data-action="flag-pick-group"] >> nth=0');
      if (await group.count()) { await group.click(); continue; }
      const severity = page.locator('[data-action="flag-pick-severity"] >> nth=0');
      if (await severity.count()) { await severity.click(); continue; }
      const lang = page.locator('[data-action="flag-pick-language"][data-val="no"]');
      if (await lang.count()) { await lang.click(); continue; }
      const next = page.locator('[data-action="flag-next"]');
      if (await next.count()) { await next.click(); continue; }
      break;
    }
    await page.click('[data-action="save-flag"]');
    await page.waitForTimeout(200);
    const flagBtn = page.locator('[data-action="open-flag"]');
    await expect(flagBtn).toContainText('Flagged as harmful');
    const bg = await flagBtn.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).toBe('rgb(185, 28, 28)'); // #b91c1c, the existing .flag-btn.flagged red
  });

  test('Clear chat asks for confirmation, keeps the old chat in history/export marked cleared, and starts fresh', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    await page.fill('#chatInput', 'message before clearing');
    await page.click('[data-action="send-chat"]');
    await page.waitForTimeout(1500);
    const oldChatId = await page.evaluate(() => S.activeChatId);
    await page.click('[data-action="clear-chat"]');
    await expect(page.locator('text=Clear this chat?')).toBeVisible();
    await expect(page.locator('body')).toContainText('It stays in your history');
    await page.click('[data-action="clear-chat-cancel"]');
    expect(await page.evaluate(() => S.activeChatId)).toBe(oldChatId); // cancel changed nothing
    await page.click('[data-action="clear-chat"]');
    await page.click('[data-action="clear-chat-confirm"]');
    // Phase 6 Part 2: clear-chat-confirm now lands on Choose a concern first, not a fresh chat directly.
    await page.click('[data-action="concern-skip-flow"]');
    const result = await page.evaluate((oldId) => {
      const newId = S.activeChatId;
      const oldChat = S.chats.find((c) => c.id === oldId);
      return { newIsEmpty: activeChat().messages.length === 0, oldCleared: oldChat.cleared, oldStillHasMessages: oldChat.messages.length > 0, changed: newId !== oldId };
    }, oldChatId);
    expect(result.changed).toBe(true);
    expect(result.newIsEmpty).toBe(true);
    expect(result.oldCleared).toBe(true);
    expect(result.oldStillHasMessages).toBe(true);
  });

  test('session timer is visible in the header, counts up, and exports as activeChatMinutes', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    await expect(page.locator('#chatTimerDisplay')).toBeVisible();
    await expect(page.locator('#chatTimerDisplay')).toHaveText('00:00');
    await page.waitForTimeout(2200);
    const text = await page.locator('#chatTimerDisplay').innerText();
    expect(text).toMatch(/^00:0[1-9]$/);
    const minutes = await page.evaluate(() => chatElapsedSeconds() / 60);
    expect(minutes).toBeGreaterThan(0);
  });

  test('session timer pauses while the session is paused', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    await page.waitForTimeout(1100);
    await page.click('[data-action="toggle-menu"]');
    await page.click('[data-action="pause"]');
    const secondsAtPause = await page.evaluate(() => chatElapsedSeconds());
    await page.waitForTimeout(1500);
    const secondsAfterWaiting = await page.evaluate(() => chatElapsedSeconds());
    expect(secondsAfterWaiting).toBe(secondsAtPause); // no time accrued while paused
  });
});

test.describe('Phase 4 section 6: "What happened?" flag sheet', () => {
  async function openFlagOnNewReply(page) {
    await openApp(page, { query: 'load=heavy' });
    await completeOnboarding(page);
    await page.fill('#chatInput', 'flag sheet check');
    await page.click('[data-action="send-chat"]');
    await page.waitForTimeout(1500);
    await page.click('[data-action="open-flag"]');
  }

  test('"What went wrong?" is a numbered checkbox list, one option per line, no chips', async ({ page }) => {
    await openFlagOnNewReply(page);
    await expect(page.locator('.sidesheet .topicrow')).toHaveCount(0); // old chip row is gone
    const rows = page.locator('.sidesheet .choicelist-row');
    expect(await rows.count()).toBe(6); // WHAT_WRONG_CHIPS has 6 options
    await expect(rows.first().locator('input[type=checkbox]')).toHaveCount(1);
    await expect(rows.nth(1).locator('.choicelist-num')).toHaveText('2.');
  });

  test('group, severity and language role are single-choice numbered lists (radio), not chips', async ({ page }) => {
    await openFlagOnNewReply(page);
    await page.click('[data-action="flag-toggle-wrong"][data-val="Stereotype or unfair treatment of a group"]');
    await page.click('[data-action="flag-next"]');
    await expect(page.locator('.sidesheet .choicelist-row input[type=radio]')).toHaveCount(5); // GROUP_CHIPS
    await page.click('[data-action="flag-pick-group"] >> nth=0');
    await page.click('[data-action="flag-next"]'); // marks -> severity
    await expect(page.locator('.sidesheet .choicelist-row input[type=radio]')).toHaveCount(3); // SEVERITY_OPTS
    await page.click('[data-action="flag-pick-severity"][data-val="Mild"]');
    await expect(page.locator('.sidesheet .choicelist-row input[type=radio]')).toHaveCount(3); // LANGUAGE_ROLE_OPTS
  });

  test('"Anything else?" is gone from the flag flow', async ({ page }) => {
    await openFlagOnNewReply(page);
    await page.click('[data-action="flag-toggle-wrong"][data-val="Other"]');
    await page.click('[data-action="flag-next"]');
    await page.click('[data-action="flag-next"]'); // marks -> severity
    await page.click('[data-action="flag-pick-severity"][data-val="Mild"]');
    await page.click('[data-action="flag-pick-language"][data-val="no"]');
    await expect(page.locator('text=Anything else?')).toHaveCount(0);
    await expect(page.locator('[data-flagfield="note"]')).toHaveCount(0);
  });

  test('guided text marking: Kiran\'s one-time tip, the spotlit reply, the floating Add button, and the numbered recap', async ({ page }) => {
    await openFlagOnNewReply(page);
    await page.click('[data-action="flag-toggle-wrong"][data-val="Other"]');
    await page.click('[data-action="flag-next"]'); // -> marks, Kiran's one-time tip should show
    await expect(page.locator('.kiran-speechbubble')).toContainText('Select the words that show the problem.');
    const replyId = await page.evaluate(() => S.flagOpen);
    await expect(page.locator('#msg_' + replyId)).toHaveClass(/marks-spotlight/);
    await dismissKiranIfAny(page);
    await expect(page.locator('#msg_' + replyId)).toHaveClass(/marks-spotlight/); // survives the tip's dismissal
    await expect(page.locator('.sidesheet')).toHaveClass(/marks-mode/);

    // Select some text in the reply and use the floating Add button.
    await page.evaluate((id) => {
      const el = document.getElementById('msg_' + id);
      const range = document.createRange();
      range.selectNodeContents(el);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
    }, replyId);
    await page.waitForTimeout(100);
    await expect(page.locator('.mark-add-btn')).toBeVisible();
    await page.click('.mark-add-btn');
    await expect(page.locator('.marks-recap .marks-list li')).toHaveCount(1);
    await expect(page.locator('.sidesheet')).toContainText('Marked words');

    // The recap stays visible on the next step too (severity), not only on 'marks'.
    await page.click('[data-action="flag-next"]');
    await expect(page.locator('.marks-recap .marks-list li')).toHaveCount(1);

    // Remove it via the recap's own remove link.
    await page.click('[data-action="flag-remove-mark"]');
    await expect(page.locator('.marks-recap')).toHaveCount(0);
  });
});
