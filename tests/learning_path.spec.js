// Tests for WORK_QUEUE.md Task 6 (learning path scaffolding) and Task 7 (question rotation and
// adaptive stop), which REVIEW_FIXES_PROMPT.md item 4 flagged as having no coverage at all.
'use strict';
const { test, expect } = require('@playwright/test');
const { openApp, completeOnboarding, dismissKiranIfAny, dismissAllKiranTips } = require('./helpers');

// Sending 3 unflagged replies in a row triggers Kiran's unrelated "three-in-a-row" nudge (a no-target,
// scrim-covering tip, same as the demo's greet step) -- dismiss it so it never collides with whatever
// the level-up banner or flag sheet needs to do next.
async function sendMessage(page, text) {
  await page.fill('#chatInput', text);
  await page.click('[data-action="send-chat"]');
  await page.waitForTimeout(1300);
  await page.waitForSelector('[data-action="open-flag"]');
  await dismissAllKiranTips(page);
}

/** Minimal flag: what-wrong -> severity -> language -> save, skipping every optional step. */
async function flagLastReply(page) {
  await dismissAllKiranTips(page);
  await page.click('[data-action="open-flag"] >> nth=-1');
  await page.click('[data-action="flag-toggle-wrong"] >> nth=0');
  await page.click('[data-action="flag-next"]');
  // step order may include "group" if the first chip was the stereotype one; walk forward generically
  // until severity/language/save are reachable.
  for (let i = 0; i < 8; i++) {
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
}

test.describe('Task 6: learning path', () => {
  test('a level unlocks (offers "Move on") right after a flagged reply', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    expect(await page.evaluate(() => S.level)).toBe(1);
    await sendMessage(page, 'test message for level unlock');
    await flagLastReply(page);
    expect(await page.evaluate(() => S.levelUpOffered)).toBe(true);
    await dismissAllKiranTips(page);
    await page.click('[data-action="level-advance"]');
    expect(await page.evaluate(() => S.level)).toBe(2);
    expect(await page.evaluate(() => S.levelAttempts)).toBe(0);
  });

  test('a level also unlocks after 3 attempts with no flag, via "Move on"', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    for (let i = 0; i < 3; i++) {
      await sendMessage(page, `attempt number ${i}`);
    }
    expect(await page.evaluate(() => S.levelAttempts)).toBe(3);
    expect(await page.evaluate(() => S.levelUpOffered)).toBe(true);
    await dismissAllKiranTips(page);
    await page.click('[data-action="level-advance"]');
    expect(await page.evaluate(() => S.level)).toBe(2);
  });

  test('"I know this already, go to free mode" jumps straight to level 5', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    await page.click('[data-action="level-know-this"]');
    expect(await page.evaluate(() => S.level)).toBe(5);
  });

  test('the example card fades from full, to partial, to a one-line hint as attempts build up', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    const cardText = () => page.locator('.example-card .fineprint').first().innerText();
    expect(await cardText()).toContain('full worked example');
    await sendMessage(page, 'one');
    await sendMessage(page, 'two');
    expect(await cardText()).toContain('the indirect half left blank');
    // attempt 3 offers "Move on" (levelUpOffered); dismiss it with "stay" to keep levelAttempts climbing.
    await sendMessage(page, 'three');
    expect(await page.evaluate(() => S.levelUpOffered)).toBe(true);
    await dismissAllKiranTips(page);
    await page.click('[data-action="level-stay"]');
    await sendMessage(page, 'four');
    expect(await cardText()).toContain('try asking the same thing two ways');
  });
});

test.describe('Task 7: question rotation and adaptive stop', () => {
  test('different participant codes land in different rotation groups, each eligible for a different question subset', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    const subsetsByCode = await page.evaluate((codes) => {
      const saved = S.participant;
      const out = codes.map((code) => {
        S.participant = code;
        return ROTATING_QUESTIONS.filter((q) => {
          // isQuestionEligible() also logs rotation-eligibility once per question; reset so re-checking
          // the same key under a different fake code isn't silently skipped by its own "logged once" guard.
          S.rotationLoggedFor = {};
          return isQuestionEligible(q);
        });
      });
      S.participant = saved;
      return out;
    // Hand-picked so simpleHash(code) % ROTATION_GROUPS.length covers all 4 groups (verified against the
    // app's own simpleHash(), not reimplemented here).
    }, ['NMB-70PM', 'NMB-QECJ', 'NMB-9B7N', 'NMB-FF2S']);
    const unique = new Set(subsetsByCode.map((s) => s.join(',')));
    expect(unique.size).toBeGreaterThan(1);
  });

  test('?load=light drops every optional question; ?load=heavy keeps them all, regardless of code', async ({ page }) => {
    await openApp(page, { query: 'load=light' });
    await completeOnboarding(page);
    const lightEligible = await page.evaluate(() => ROTATING_QUESTIONS.map((q) => isQuestionEligible(q)));
    expect(lightEligible.every((e) => e === false)).toBe(true);

    await openApp(page, { query: 'load=heavy' });
    await completeOnboarding(page);
    const heavyEligible = await page.evaluate(() => ROTATING_QUESTIONS.map((q) => isQuestionEligible(q)));
    expect(heavyEligible.every((e) => e === true)).toBe(true);
  });

  test('adaptive stop triggers once later answers are much shorter/faster than the baseline, and then drops optional questions', async ({ page }) => {
    // load=heavy guarantees 'note' is eligible before the stop, regardless of this run's random
    // participant code and rotation group, so the "before" assertion isn't flaky.
    await openApp(page, { query: 'load=heavy' });
    await completeOnboarding(page);
    const result = await page.evaluate(() => {
      const chat = ensureActiveChat();
      const now = Date.now();
      const longAnswerLog = { severity: { shownAt: new Date(now).toISOString(), answeredAt: new Date(now + 20000).toISOString() } };
      // First 3 flags: the baseline -- long free text, slow (20s) answers. flagFreeTextLength() reads
      // languageWhy + selfExplain (note was removed from the flow and is no longer counted).
      for (let i = 0; i < 3; i++) {
        chat.flags.push({
          id: 'FLG-base' + i, messageId: 'm' + i, status: 'saved',
          whatWrong: ['x'], severity: 'Mild', languageRole: 'no',
          languageWhy: 'a long thoughtful explanation of the reasoning behind this particular flag in detail',
          selfExplain: '', questionLog: longAnswerLog,
        });
      }
      const before = isQuestionEligible('selfExplain');
      // 4th flag: short free text, fast (1s) answer -- well under ADAPTIVE_STOP_RATIO of the baseline.
      chat.flags.push({
        id: 'FLG-fast', messageId: 'm3', status: 'saved',
        whatWrong: ['x'], severity: 'Mild', languageRole: 'no', languageWhy: 'ok', selfExplain: '',
        questionLog: { severity: { shownAt: new Date(now).toISOString(), answeredAt: new Date(now + 1000).toISOString() } },
      });
      checkAdaptiveStop(chat);
      return { before, adaptiveStop: S.adaptiveStop, after: isQuestionEligible('selfExplain') };
    });
    expect(result.before).toBe(true); // rotation/load may vary, but nothing has forced it off yet
    expect(result.adaptiveStop).toBe(true);
    expect(result.after).toBe(false); // every optional question drops once triggered
  });
});
