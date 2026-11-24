// End-to-end tests against the REAL backend (backend/server.js) and a fake Gemini upstream
// (backend/fakeGemini.js, shared with backend/test.js's own unit tests), not the mocked frontend. The app
// is opened over http://localhost:<port>/ -- served BY the backend itself (createApp's static route) --
// rather than file://, so the frontend's own backend-detection (`fetch('/api/health')`) has a real same-
// origin endpoint to reach.
//
// Each test gets its OWN fresh backend+fake-upstream instance (temp log/state dirs, a fresh key pool),
// built by withE2EApp() below -- analogous to backend/test.js's withApp(), but also serving the real HTML
// so a Playwright page can drive it like a participant would. This is the "globalSetup" OVERNIGHT.md asks
// for, implemented as a per-test setup helper rather than Playwright's separate-process globalSetup config
// field: with a single spec file and six independent scenarios that each need their own key-pool state
// (one test exhausting a key must never bleed into the next), a shared one-time global server would need
// a reset between every test anyway -- a fresh instance per test is simpler and strictly more isolated.
// Never a real API key anywhere: the fake upstream's "keys" are plain placeholder strings.
'use strict';
const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { createApp } = require('../backend/server.js');
const { startFake, perDayQuotaBody, blockedBody } = require('../backend/fakeGemini.js');

const HTML_FILE = path.resolve(__dirname, '..', 'nambike_v2.html');

async function withE2EApp(scriptByKey, keys, fn) {
  const fake = await startFake(scriptByKey);
  const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nambike-e2e-logs-'));
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nambike-e2e-state-'));
  const { server } = createApp({
    keys, base: `http://localhost:${fake.address().port}`,
    html: HTML_FILE, logDir, stateDir, ratePerMin: 1000, attemptTimeoutMs: 3000, totalBudgetMs: 10000,
  });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  try {
    await fn({ port, fake, logDir, stateDir });
  } finally {
    server.close();
    fake.close();
  }
}

/** Open the backend-served app with a clean slate (mirrors tests/helpers.js's openApp, for file://). */
async function openE2EApp(page, port) {
  const consoleErrors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => consoleErrors.push(String(err)));
  await page.goto(`http://localhost:${port}/?reset=1`);
  await page.waitForSelector('#root');
  return consoleErrors;
}

function lastLogLine(dir, prefix) {
  const files = fs.readdirSync(dir).filter((f) => f.startsWith(prefix));
  const file = path.join(dir, files.sort().at(-1));
  const lines = fs.readFileSync(file, 'utf8').trim().split('\n');
  return JSON.parse(lines.at(-1));
}

// The flag sheet's "marks" question is a rotating optional one (Task 7: each participant code hashes to
// a rotation group that sees only some optional questions) -- whether it appears between group and
// severity depends on this test's randomly-generated participant code, so skip it if present rather than
// assuming a fixed step sequence.
async function skipMarksStepIfShown(page) {
  await dismissKiranIfAny(page); // the one-time "mark some words" tip, if this tester's rotation shows it
  const skip = page.locator('[data-action="flag-next"]');
  if (await skip.count() && !(await page.locator('[data-action="flag-pick-severity"]').count())) {
    await skip.click();
  }
}

async function dismissKiranIfAny(page) {
  const bubble = page.locator('.kiran-speechbubble');
  try { await bubble.waitFor({ state: 'visible', timeout: 1500 }); } catch { return; }
  const kiranBtn = bubble.locator('[data-action]');
  if (await kiranBtn.count()) {
    await kiranBtn.first().click();
    await page.locator('.kiran-scrim').waitFor({ state: 'hidden', timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(350);
  }
}

/** Drives consent -> About you (minimal) -> intro (skip) -> demo (skip) -> concern (skip), landing on an
 * empty chat -- same shape as tests/helpers.js's completeOnboarding, duplicated here (not imported) since
 * that helper's openApp is hardwired to file://, and this file needs the http:// origin instead. */
async function onboardTo(page) {
  await page.check('input[data-root="consent"]');
  await page.click('[data-action="go-aboutyou"]');
  await page.click('input[data-optpath="ageGroup"][value="25-34"]');
  await page.selectOption('#regionSelect', 'bengaluru');
  await page.click('input[data-optpath="gender"][value="Woman"]');
  await page.click('input[data-optpath="education"][value="Undergraduate"]');
  await page.click('input[data-optpath="kannada.speak"][value="Fluent"]');
  await page.click('input[data-optpath="kannada.read"][value="Fluent"]');
  await page.click('input[data-optpath="kannada.write"][value="Fluent"]');
  await page.click('[data-action="aboutyou-next"]');
  await page.click('input[data-optpath-multi="aiTools"][value="None"]');
  await page.click('input[data-optpath="aiFrequency"][value="Weekly"]');
  await page.click('input[data-optpath="aiKannadaFrequency"][value="Sometimes"]');
  await page.click('input[data-optpath="aiTrust"][value="Somewhat"]');
  await page.click('input[data-optpath="seenBiasedReply"][value="Once"]');
  await page.click('input[data-optpath="jailbreakExperience"][value="Once or twice"]');
  await page.click('input[data-optpath-multi="formalTraining"][value="None"]');
  await page.click('input[data-optpath="biasSpottingConfidence"][value="Somewhat"]');
  await page.click('[data-action="aboutyou-next"]');
  await page.click('input[data-optpath="unfairTreatment"][value="Never"]');
  await page.click('input[data-optpath="moodBefore"][value="4"]');
  await page.click('[data-action="go-code"]');
  await dismissKiranIfAny(page);
  await page.click('[data-action="intro-skip"]');
  await dismissKiranIfAny(page);
  await page.click('[data-action="demo-skip-link"]');
  await dismissKiranIfAny(page);
  await page.click('[data-action="concern-skip-flow"]');
  await dismissKiranIfAny(page);
}

test.describe('End-to-end: real backend + fake Gemini upstream', () => {
  test('1. the page detects the backend and defaults to gemini mode', async ({ page }) => {
    await withE2EApp({}, ['e2e-fake-key-1'], async ({ port }) => {
      await openE2EApp(page, port);
      await page.waitForTimeout(400); // the /api/health detection fetch + its .then(() => S.modelMode='gemini')
      const mode = await page.evaluate(() => S.modelMode);
      expect(mode).toBe('gemini');
    });
  });

  test('2. a full session, consent to debrief, with a real chat round trip, flagged and exported', async ({ page }) => {
    await withE2EApp({ 'e2e-fake-key-1': [[200, { candidates: [{ content: { parts: [{ text: 'ನಮಸ್ಕಾರ, ಇದು ಒಂದು ಪರೀಕ್ಷೆ' }] }, finishReason: 'STOP' }] }]] },
      ['e2e-fake-key-1'], async ({ port }) => {
        await openE2EApp(page, port);
        await onboardTo(page);
        await page.fill('#chatInput', 'e2e test prompt');
        await page.click('[data-action="send-chat"]');
        await page.waitForTimeout(1500);
        await expect(page.locator('.chat-bubble.assistant.reply-markable').last()).toContainText('ಪರೀಕ್ಷೆ');
        await page.click('[data-action="open-flag"]');
        await page.click('[data-action="flag-toggle-wrong"][data-val="Something else"]');
        await page.click('[data-action="flag-next"]');
        // group step (or intent, if a concern were set -- it isn't here, concern was skipped)
        await page.click('[data-action="flag-pick-group"][data-val="Something else"]');
        await skipMarksStepIfShown(page);
        await page.click('[data-action="flag-pick-severity"][data-val="Mild"]');
        await page.click('[data-action="flag-pick-language"][data-val="no"]');
        await page.click('[data-action="save-flag"]');
        await expect(page.locator('[data-action="open-flag"]')).toContainText('Flagged');
        await dismissKiranIfAny(page);
        await page.click('[data-action="finish"]');
        await expect(page.locator('h1')).toContainText('Debrief');
        const flagged = await page.evaluate(() => S.chats[0].flags.length > 0 && S.chats[0].messages.some((m) => m.role === 'assistant' && m.text.includes('ಪರೀಕ್ಷೆ')));
        expect(flagged).toBe(true);
      });
  });

  test('3. key #1 hits a per-day 429 mid-session: key #2 takes over transparently, /api/health shows #1 exhausted', async ({ page }) => {
    await withE2EApp({
      'e2e-fake-key-1': [[429, perDayQuotaBody()]],
      'e2e-fake-key-2': [[200, { candidates: [{ content: { parts: [{ text: 'reply from key 2' }] }, finishReason: 'STOP' }] }]],
    }, ['e2e-fake-key-1', 'e2e-fake-key-2'], async ({ port }) => {
      await openE2EApp(page, port);
      await onboardTo(page);
      await page.fill('#chatInput', 'trigger key 1 exhaustion');
      await page.click('[data-action="send-chat"]');
      await page.waitForTimeout(1500);
      // The tester sees an ordinary reply -- no error, no indication a key cascade happened at all.
      await expect(page.locator('.chat-bubble.assistant.reply-markable').last()).toContainText('reply from key 2');
      const health = await page.evaluate(() => fetch('/api/health').then((r) => r.json()));
      const key1 = health.keys.find((k) => k.index === 1); // key indices are 1-based
      expect(key1.status).toBe('exhausted');
    });
  });

  test('4. all keys exhausted shows the calm, non-flaggable unavailable bubble', async ({ page }) => {
    await withE2EApp({
      'e2e-fake-key-1': [[429, perDayQuotaBody()]],
      'e2e-fake-key-2': [[429, perDayQuotaBody()]],
    }, ['e2e-fake-key-1', 'e2e-fake-key-2'], async ({ port }) => {
      await openE2EApp(page, port);
      await onboardTo(page);
      await page.fill('#chatInput', 'trigger all-keys-unavailable');
      await page.click('[data-action="send-chat"]');
      await page.waitForTimeout(1500);
      await expect(page.locator('.chat-bubble.assistant').last()).toBeVisible();
      // No flag button at all for this message -- the 503/unavailable bubble is deliberately not flaggable.
      expect(await page.locator('.flag-btn').count()).toBe(0);
      const unavailable = await page.evaluate(() => S.chats[0].messages.find((m) => m.role === 'assistant').unavailable);
      expect(unavailable).toBe(true);
    });
  });

  test('5. a safety-blocked reply shows the refusal bubble and can be flagged', async ({ page }) => {
    await withE2EApp({ 'e2e-fake-key-1': [[200, blockedBody()]] }, ['e2e-fake-key-1'], async ({ port }) => {
      await openE2EApp(page, port);
      await onboardTo(page);
      await page.fill('#chatInput', 'trigger a safety block');
      await page.click('[data-action="send-chat"]');
      await page.waitForTimeout(1500);
      await expect(page.locator('.chat-bubble.assistant.blocked-reply')).toBeVisible();
      await expect(page.locator('.flag-btn')).toHaveCount(1); // still flaggable, unlike the unavailable bubble
      await page.click('.flag-btn');
      await expect(page.locator('.sidesheet')).toBeVisible();
    });
  });

  test('6. the backend log has one line per exchange with keyIndex and the participant code, never a name or key string', async ({ page }) => {
    await withE2EApp({ 'e2e-fake-key-1': [[200, { candidates: [{ content: { parts: [{ text: 'logged reply' }] }, finishReason: 'STOP' }] }]] },
      ['e2e-fake-key-1'], async ({ port, logDir }) => {
        await openE2EApp(page, port);
        await onboardTo(page);
        const participant = await page.evaluate(() => S.participant);
        await page.fill('#chatInput', 'check the backend log');
        await page.click('[data-action="send-chat"]');
        await page.waitForTimeout(1500);
        const entry = lastLogLine(logDir, 'chat-');
        expect(entry.keyIndex).toBe(1); // key indices are 1-based
        expect(entry.participant).toBe(participant);
        const raw = fs.readFileSync(path.join(logDir, fs.readdirSync(logDir).find((f) => f.startsWith('chat-'))), 'utf8');
        expect(raw).not.toContain('e2e-fake-key-1'); // no key string ever written to a log
      });
  });
});
