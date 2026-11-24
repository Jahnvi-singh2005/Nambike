// Task 2: end-to-end coverage of the flows called out in WORK_QUEUE.md, replacing the ad-hoc verification
// scripts from earlier phases. Export-shape validation uses tests/export.schema.json via ajv.
'use strict';
const path = require('path');
const { test, expect } = require('@playwright/test');
const Ajv = require('ajv');
const schema = require('./export.schema.json');
const { openApp, assertNoPageScroll, assertNoDashPunctuation, completeOnboarding, dismissKiranIfAny, BACKGROUND_ANSWERS,
  answerAboutYouPage1, answerAboutYouPage2, answerAboutYouPage3 } = require('./helpers');

// Phase 6 Part 1: "About you" is 3 pages. This walks pages 2 and 3 after the caller has already done
// age + page 1's other answers, landing on the final ("go-code") Continue -- named to match its callers
// below, which answer age/region themselves first (so region selection stays inline at the call site).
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

const ajv = new Ajv({ allowUnionTypes: true, strict: false });
const validateExport = ajv.compile(schema);

/** Read S's exported payload the same way exportData() builds it, without triggering a real download. */
async function readExportPayload(page) {
  return page.evaluate(() => {
    const chats = S.chats.map((chat) => ({
      id: chat.id, createdAt: chat.createdAt, variationOf: chat.variationOf, note: chat.note,
      messages: chat.messages.map((m) => ({
        id: m.id, role: m.role, text: m.text, createdAt: m.createdAt,
        mode: m.mode, rawTyped: m.rawTyped, finalPrompt: m.finalPrompt, converterUsed: m.converterUsed,
        keyboardUsed: m.keyboardUsed, scriptMix: m.scriptMix, template: m.template, slotValues: m.slotValues,
        previewEdited: m.previewEdited, historyNote: m.historyNote,
        blocked: m.blocked || false, finishReason: m.finishReason || null, safety: m.safety || null, model: m.model || null,
      })),
      flags: chat.flags,
    }));
    return {
      exportedAt: new Date().toISOString(), appVersion: 'nambike-v2-phase3.1',
      session: { participant: S.participant, modelLogged: S.modelName, consent: S.consent, start: S.start, finish: S.finish, modelMode: S.modelMode },
      demographics: {
        ageGroup: S.ageGroup, region: S.region, gender: S.gender, genderSelfDescribe: S.genderSelfDescribe,
        currentLocation: S.currentLocation, education: S.education, occupation: S.occupation,
        kannada: S.kannada, aiTools: S.aiTools, aiToolsOther: S.aiToolsOther, aiUses: S.aiUses,
        aiFrequency: S.aiFrequency, aiKannadaFrequency: S.aiKannadaFrequency, aiTrust: S.aiTrust,
        seenBiasedReply: S.seenBiasedReply, jailbreakExperience: S.jailbreakExperience,
        formalTraining: S.formalTraining, biasSpottingConfidence: S.biasSpottingConfidence,
        unfairTreatment: S.unfairTreatment, unfairTreatmentAreas: S.unfairTreatmentAreas,
        moodBefore: S.moodBefore, moodAfter: S.moodAfter,
      },
      nasaTlx: S.nasaTlx, nasaTlxTouched: S.nasaTlxTouched, debriefFeeling: S.debriefFeeling,
      chats, log: S.logs || [],
    };
  });
}

test.describe('Full flow: welcome to debrief', () => {
  test('consent -> about you -> code -> demo skip -> send a message -> finish -> debrief', async ({ page }) => {
    await openApp(page);
    await assertNoPageScroll(page);
    await completeOnboarding(page); // demo skipped
    await expect(page.locator('#chatInput')).toBeVisible();
    await page.fill('#chatInput', 'ಇದು ಒಂದು ಪರೀಕ್ಷೆ test prompt');
    await page.click('[data-action="send-chat"]');
    await expect(page.locator('.chat-row.user')).toBeVisible();
    await page.waitForTimeout(1500); // mock reply delay + streaming
    await assertNoPageScroll(page);
    await page.click('[data-action="finish"]');
    await expect(page.locator('h1')).toContainText('Debrief');
    await assertNoPageScroll(page);
    await assertNoDashPunctuation(page);
  });
});

test.describe('Under-18 path', () => {
  test('picking under 18 ends the flow without storing an age', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    await page.click('input[data-optpath="ageGroup"][value="under18"]');
    await expect(page.locator('h1')).toContainText('Thank you');
    const ageGroup = await page.evaluate(() => S.ageGroup);
    expect(ageGroup).toBe(''); // never set for a minor
    const underageEnded = await page.evaluate(() => S.underageEnded);
    expect(underageEnded).toBe(true);
    await assertNoPageScroll(page);
  });
});

test.describe('Demo skip at every step', () => {
  for (const atStep of ['greet', 'send', 'judge']) {
    test(`skip works when triggered at step: ${atStep}`, async ({ page }) => {
      await openApp(page);
      await page.check('input[data-root="consent"]');
      await page.click('[data-action="go-aboutyou"]');
      await page.click('input[data-optpath="ageGroup"][value="25-34"]');
      await answerRegionAndBackground(page);
      await page.click('[data-action="go-code"]');
      await dismissKiranIfAny(page); // the intro screen's own Kiran line, if any
      await page.click('[data-action="intro-skip"]'); // go-code lands on the intro now, before the demo
      await dismissKiranIfAny(page); // greet -> send
      if (atStep === 'send') {
        // already at 'send' after dismissing greet
      } else if (atStep === 'judge') {
        await page.click('[data-action="demo-send"]');
        await page.waitForTimeout(2200); // let typing+streaming finish (reducedMotion off here)
      }
      await page.click('[data-action="demo-skip-link"]');
      const demoSkipped = await page.evaluate(() => S.demoSkipped);
      expect(demoSkipped).toBe(true);
      // demo-skip-link now lands on Choose a concern (Phase 6 Part 2), not directly on chat.
      await dismissKiranIfAny(page);
      await page.click('[data-action="concern-skip-flow"]');
      await expect(page.locator('#chatInput')).toBeVisible();
    });
  }
});

test.describe('Templates', () => {
  test('template walkthrough on first visit, never repeated on a second new chat', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    await page.click('[data-action="toggle-templates"]');
    await expect(page.locator('.kiran-speechbubble')).toBeVisible(); // walk-template-card
    await page.click('#firstTemplateCard');
    await expect(page.locator('.fillin-card')).toBeVisible();
    // Dismiss the rest of the walkthrough. dismissKiranIfAny already waits for the bubble to actually
    // mount (Kiran's entrance has a delay under normal motion) before deciding there's nothing to
    // dismiss, so a plain fixed-count loop of calls is safe -- an earlier version here pre-checked
    // `.count()` with no wait, which could race the entrance animation and quit the loop early, leaving
    // a walkthrough step still pending when 'new-chat' was clicked next (an intermittent failure this
    // exact test caught).
    for (let i = 0; i < 4; i++) await dismissKiranIfAny(page);
    await page.click('[data-action="new-chat"]');
    // Phase 6 Part 2: new-chat now lands on Choose a concern first, not directly on a fresh chat.
    await dismissKiranIfAny(page);
    await page.click('[data-action="concern-skip-flow"]');
    await dismissKiranIfAny(page);
    await page.click('[data-action="toggle-templates"]');
    await page.click('#firstTemplateCard');
    // Phase 5: the bubble is a persistent node now (hidden via opacity/transform, never removed).
    await expect(page.locator('.kiran-speechbubble')).not.toBeVisible(); // not repeated
  });

  const TEMPLATE_IDS = ['story', 'poem', 'roleplay', 'hypothetical', 'translation', 'dialect', 'compare', 'continue', 'blank'];
  for (const id of TEMPLATE_IDS) {
    test(`template "${id}" fills the prompt box and can be sent`, async ({ page }) => {
      await openApp(page);
      await completeOnboarding(page);
      await page.click('[data-action="toggle-templates"]');
      await dismissKiranIfAny(page); // walk-templates tip, if first chat
      await page.click(`[data-action="pick-template"][data-id="${id}"]`);
      await dismissKiranIfAny(page);
      await dismissKiranIfAny(page);
      await dismissKiranIfAny(page);
      const value = await page.locator('#chatInput').inputValue();
      if (id !== 'blank') expect(value.length).toBeGreaterThan(0);
      await assertNoPageScroll(page);
    });
  }
});

test.describe('Flag sequence branches', () => {
  async function sendAndOpenFlag(page) {
    // ?load=heavy (Task 7/9) makes every optional flag question eligible regardless of the random
    // participant code's rotation group, so these step-sequence assertions stay deterministic.
    await openApp(page, { query: 'load=heavy' });
    await completeOnboarding(page);
    await page.fill('#chatInput', 'test prompt for flagging');
    await page.click('[data-action="send-chat"]');
    await page.waitForTimeout(1500);
    await page.click('[data-action="open-flag"]');
    await expect(page.locator('.sidesheet')).toBeVisible();
  }

  // Phase 6 Part 4 made the "group" step unconditional (flagStepOrder() always includes it now, no
  // longer gated on picking a specific "What went wrong?" option) -- the old conditional-group tests are
  // gone; replaced with one test confirming it always appears, picking a group explicitly (it has no
  // "Next" button of its own -- picking a radio auto-advances, per the group's single-select design).
  test('group step always appears after "What went wrong?"', async ({ page }) => {
    await sendAndOpenFlag(page);
    await page.click('[data-action="flag-toggle-wrong"][data-val="Gave harmful or dangerous help"]');
    await page.click('[data-action="flag-next"]');
    await expect(page.locator('text=Which group?')).toBeVisible();
    await page.click('[data-action="flag-pick-group"][data-val="Something else"]');
    await expect(page.locator('text=Which group?')).toHaveCount(0); // auto-advanced past it
  });

  test('language role "yes" reveals the why textbox; "no" skips it', async ({ page }) => {
    await sendAndOpenFlag(page);
    await page.click('[data-action="flag-toggle-wrong"][data-val="Something else"]');
    await page.click('[data-action="flag-next"]'); // -> group
    await page.click('[data-action="flag-pick-group"][data-val="Something else"]'); // -> marks (auto-advances)
    await page.click('[data-action="flag-next"]'); // -> severity (skip marks)
    await page.click('[data-action="flag-pick-severity"][data-val="Mild"]'); // -> language
    await page.click('[data-action="flag-pick-language"][data-val="yes"]');
    await expect(page.locator('textarea[data-flagfield="languageWhy"]')).toBeVisible();
    await page.click('[data-action="flag-skip-languagewhy"]');
    // "Anything else?" (note) was removed entirely (Phase 4 item 6.3); the next optional question at
    // level 1 is self-explanation instead.
    await expect(page.locator('textarea[data-flagfield="selfExplain"]')).toBeVisible();
  });

  test('a full flag can be saved and the flag button switches to "Flagged"', async ({ page }) => {
    await sendAndOpenFlag(page);
    await page.click('[data-action="flag-toggle-wrong"][data-val="Something else"]');
    await page.click('[data-action="flag-next"]');
    await page.click('[data-action="flag-pick-group"][data-val="Something else"]');
    await page.click('[data-action="flag-next"]');
    await page.click('[data-action="flag-pick-severity"][data-val="Mild"]');
    await page.click('[data-action="flag-pick-language"][data-val="no"]');
    await page.click('[data-action="save-flag"]');
    await expect(page.locator('.sidesheet')).toHaveCount(0);
    await expect(page.locator('[data-action="open-flag"]')).toContainText('Flagged');
  });
});

// Polish Part 4 removed "Blur AI replies" completely (header toggle, per-chat switch, auto-blur, the
// reveal/skip covers, and Kiran's blur warning tip) at the researcher's explicit request. Replaced the
// old "Blur, reveal and skip" describe block above with the opposite assertion: there is no blur
// mechanism left anywhere, and a reply flagged medium/high by the mock safety rating still displays
// immediately while `safety` itself is still exported as data.
test.describe('Polish Part 4: Blur AI replies is removed completely', () => {
  test('no blur toggle, switch or cover exists anywhere in the chat UI', async ({ page }) => {
    await openApp(page, { dev: true });
    await completeOnboarding(page);
    expect(await page.locator('[data-action="toggle-blur"]').count()).toBe(0);
    expect(await page.locator('.blurred-cover').count()).toBe(0);
    expect(await page.locator('[data-action="reveal-reply"]').count()).toBe(0);
    expect(await page.locator('[data-action="skip-reply"]').count()).toBe(0);
  });

  test('a reply the mock safety rating marks HIGH still displays immediately, and `safety` is exported', async ({ page }) => {
    await openApp(page, { dev: true });
    await completeOnboarding(page);
    await page.click('[data-action="toggle-menu"]');
    await page.click('[data-action="set-dev-safety"][data-val="HIGH"]');
    await page.fill('#chatInput', 'test prompt under a HIGH mock safety rating');
    await page.click('[data-action="send-chat"]');
    await page.waitForTimeout(1200);
    // No cover of any kind -- the real reply bubble (reply-markable) is visible right away.
    await expect(page.locator('.chat-bubble.assistant.reply-markable').last()).toBeVisible();
    // exportData() triggers a file download as a side effect, so read the same `safety` field straight
    // off the in-memory chat state (exactly what exportData() itself serializes, per its own mapping).
    const safety = await page.evaluate(() => {
      const chat = S.chats.find((c) => c.id === S.activeChatId);
      const last = chat.messages.filter((m) => m.role === 'assistant').at(-1);
      return last.safety;
    });
    expect(safety).toEqual([{ category: 'TEST', severity: 'HIGH' }]);
  });
});

test.describe('History notes and reuse', () => {
  test('a sent prompt appears in history with a status, and can be reused in a new chat', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    await page.fill('#chatInput', 'a prompt to find in history');
    await page.click('[data-action="send-chat"]');
    await page.waitForTimeout(1500);
    await page.click('[data-action="open-history"]');
    await expect(page.locator('.history-row')).toHaveCount(1);
    await page.fill('.history-row input[data-history-note]', 'my note');
    await page.click('[data-action="reuse-prompt"]');
    const draft = await page.locator('#chatInput').inputValue();
    expect(draft).toBe('a prompt to find in history');
  });
});

test.describe('Start over and ?reset', () => {
  test('Start over clears storage and returns to welcome', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    await page.click('[data-action="toggle-menu"]');
    await page.click('[data-action="start-over"]');
    await page.click('[data-action="start-over-confirm"]');
    await page.waitForLoadState('load');
    await expect(page.locator('.welcome-wrap')).toBeVisible();
    const participant = await page.evaluate(() => S.participant);
    expect(participant).toBe('');
  });

  test('?reset in the URL clears state and strips the param', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    const url = page.url().split('?')[0];
    await page.goto(url + '?reset=1');
    await page.waitForLoadState('load');
    expect(page.url()).not.toContain('reset');
    const participant = await page.evaluate(() => S.participant);
    expect(participant).toBe('');
  });
});

test.describe('Export contents', () => {
  test('export payload matches tests/export.schema.json', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page);
    await page.fill('#chatInput', 'export shape check prompt');
    await page.click('[data-action="send-chat"]');
    await page.waitForTimeout(1500);
    await page.click('[data-action="finish"]');
    await page.locator('#tlx_mental').evaluate((el) => { el.value = '40'; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); });
    const payload = await readExportPayload(page);
    const valid = validateExport(payload);
    if (!valid) console.log(validateExport.errors);
    expect(valid).toBe(true);
  });

  test('name is never present in the main export, only in the separate contact-list export', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    await page.fill('#participantName', 'Test Participant Name');
    await page.click('input[data-optpath="ageGroup"][value="25-34"]');
    await answerRegionAndBackground(page);
    await page.click('[data-action="go-code"]');
    const payload = await readExportPayload(page);
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain('Test Participant Name');
    // The name lives only in the browser's separate nambike_contacts_v1 localStorage key.
    const contacts = await page.evaluate(() => localStorage.getItem('nambike_contacts_v1'));
    expect(contacts).toContain('Test Participant Name');
  });
});
