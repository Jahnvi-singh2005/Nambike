// Shared test helpers for the nambike_v2.html Playwright suite.
// The app is a single self-contained file with no build step or server, so every test opens it via
// file:// with a fresh localStorage (a random ?reset query string guarantees a clean slate without
// needing to clear storage out of band, since ?reset is handled by the page itself before S loads).
'use strict';
const path = require('path');

const FILE_URL = 'file://' + path.resolve(__dirname, '..', 'nambike_v2.html').replace(/\\/g, '/');

/** Open the app with a clean slate. extra query params (e.g. 'dev', 'pseudo', 'load=heavy') may be passed. */
async function openApp(page, { dev = false, query = '' } = {}) {
  const consoleErrors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => consoleErrors.push(String(err)));
  const params = ['reset=1'];
  if (dev) params.push('dev=1');
  if (query) params.push(query);
  await page.goto(`${FILE_URL}?${params.join('&')}`);
  await page.waitForSelector('#root');
  page._consoleErrors = consoleErrors;
  return consoleErrors;
}

/** Assert no horizontal/vertical page scroll (CLAUDE.md: every screen fits without page scroll). */
async function assertNoPageScroll(page) {
  const overflow = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
    scrollH: document.documentElement.scrollHeight,
    clientH: document.documentElement.clientHeight,
  }));
  if (overflow.scrollW > overflow.clientW + 1) {
    throw new Error(`Horizontal page scroll: scrollWidth=${overflow.scrollW} > clientWidth=${overflow.clientW}`);
  }
  if (overflow.scrollH > overflow.clientH + 1) {
    throw new Error(`Vertical page scroll: scrollHeight=${overflow.scrollH} > clientHeight=${overflow.clientH}`);
  }
}

/** Assert no em dash (U+2014) or en dash (U+2013) appears anywhere in the page's visible text. */
async function assertNoDashPunctuation(page) {
  const text = await page.evaluate(() => document.body.innerText);
  const bad = text.match(/[–—][^]{0,20}/);
  if (bad) throw new Error(`Found em/en dash in visible text near: "${bad[0]}"`);
}

/** Relative luminance contrast ratio helper (WCAG). colors as 'rgb(r, g, b)' strings. */
function relLuminance([r, g, b]) {
  const srgb = [r, g, b].map((v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
}
function parseRgb(str) {
  const m = str.match(/rgba?\(([^)]+)\)/);
  if (!m) return [255, 255, 255];
  return m[1].split(',').slice(0, 3).map((x) => parseFloat(x));
}
function contrastRatio(fg, bg) {
  const l1 = relLuminance(parseRgb(fg)) + 0.05;
  const l2 = relLuminance(parseRgb(bg)) + 0.05;
  return l1 > l2 ? l1 / l2 : l2 / l1;
}

/** Dismiss every Kiran tip currently queued (a kiranSequence can hold more than one step), not just the
 * first -- repeatedly calls dismissKiranIfAny, up to a small cap so a genuine stall still surfaces. Does
 * NOT pre-check for a bubble before calling: .kiran-scrim mounts immediately but .kiran-speechbubble only
 * once the ~290ms "entering" phase finishes, so a count-based early exit can race a tip that is about to
 * appear and wrongly conclude there is nothing to dismiss. */
async function dismissAllKiranTips(page, maxSteps = 5) {
  for (let i = 0; i < maxSteps; i++) {
    const stillActive = await page.evaluate(() => !!S.kiranActive);
    if (!stillActive) return;
    await dismissKiranIfAny(page);
  }
}

/** Dismiss Kiran's current tip via its own bubble button, if one is showing (a no-op otherwise).
 * Kiran's bubble only mounts once its ~290ms "entering" transition finishes (KIRAN_SPEC's enter
 * animation), so this first waits briefly for the bubble itself to appear rather than checking for it
 * instantly (a zero-wait count() check races the entering animation and silently no-ops). It then waits
 * out the leave transition too, so a still-fading scrim from the dismissed step doesn't go on
 * intercepting clicks meant for whatever comes next. */
async function dismissKiranIfAny(page) {
  const bubble = page.locator('.kiran-speechbubble');
  try {
    await bubble.waitFor({ state: 'visible', timeout: 1500 });
  } catch {
    return; // no Kiran tip showing at all
  }
  const kiranBtn = bubble.locator('[data-action]');
  if (await kiranBtn.count()) {
    await kiranBtn.first().click();
    // Phase 5: the scrim is now a persistent node (hidden via the `hidden` attribute, never detached
    // from the DOM), so "hidden" (not "detached") is the state that actually signals dismissal.
    await page.locator('.kiran-scrim').waitFor({ state: 'hidden', timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(350);
  }
}

// Phase 6 Part 1: "About you" page 1 answers. Answered by [path, value] pair (several questions share an
// option label, e.g. "Never" appears on multiple pages, so a value-only selector would be ambiguous).
const ABOUTYOU_PAGE1_ANSWERS = [
  ['gender', 'Woman'], ['education', 'Undergraduate'],
  ['kannada.speak', 'Fluent'], ['kannada.read', 'Fluent'], ['kannada.write', 'Conversational'],
];
// Phase 6 Part 1: page 2 ("You and AI"). aiTools/formalTraining are multi-select (pick-answer-multi).
const ABOUTYOU_PAGE2_MULTI = [
  ['aiTools', 'ChatGPT'], ['aiUses', 'Writing help'], ['formalTraining', 'None'],
];
const ABOUTYOU_PAGE2_SINGLE = [
  ['aiFrequency', 'Weekly'], ['aiKannadaFrequency', 'Sometimes'], ['aiTrust', 'Somewhat'],
  ['seenBiasedReply', 'Once'], ['jailbreakExperience', 'Once or twice'], ['biasSpottingConfidence', 'Somewhat'],
];
// Phase 6 Part 1: page 3 ("Before we start"). unfairTreatment:'Never' keeps the optional areas question
// hidden so the default flow here doesn't depend on that conditional; moodBefore is a 1-5 scale.
const ABOUTYOU_PAGE3_ANSWERS = [['unfairTreatment', 'Never']];
// Kept for any spec that still imports the old name (single-select "pick-answer" clicks on page 1).
const BACKGROUND_ANSWERS = ABOUTYOU_PAGE1_ANSWERS;

// Polish Part 1 (POLISH_PROMPT.md) replaced every pill chip with the one option system: single-select
// options are now real `<input type=radio data-optpath="...">`, multi-select are
// `<input type=checkbox data-optpath-multi="...">`, both read by the shared 'change' listener (not the
// old 'pick-answer'/'pick-answer-multi'/'pick-answer-num'/'pick-age' click actions, all removed).
async function answerAboutYouPage1(page) {
  await page.click('input[data-optpath="ageGroup"][value="25-34"]');
  await page.selectOption('#regionSelect', 'bengaluru');
  for (const [path, val] of ABOUTYOU_PAGE1_ANSWERS) {
    await page.click(`input[data-optpath="${path}"][value="${val}"]`);
  }
}
async function answerAboutYouPage2(page) {
  for (const [path, val] of ABOUTYOU_PAGE2_MULTI) {
    await page.click(`input[data-optpath-multi="${path}"][value="${val}"]`);
  }
  for (const [path, val] of ABOUTYOU_PAGE2_SINGLE) {
    await page.click(`input[data-optpath="${path}"][value="${val}"]`);
  }
}
async function answerAboutYouPage3(page) {
  for (const [path, val] of ABOUTYOU_PAGE3_ANSWERS) {
    await page.click(`input[data-optpath="${path}"][value="${val}"]`);
  }
  await page.click('input[data-optpath="moodBefore"][value="4"]');
}

/** Drive through welcome -> about you (3 pages) -> the red-teaming intro (skipped) -> demo (skipped) ->
 * Choose a concern (skipped) -> chat screen, landing on an empty chat. Phase 6 added the intro and concern
 * screens between About you and the demo/chat; Phase 4 item 3 already removed the old participant-code
 * screen (the code is still generated, just shown in Help & leave and on debrief instead). */
async function completeOnboarding(page, { skipDemo = true, skipIntro = true, skipConcern = true } = {}) {
  await page.check('input[data-root="consent"]');
  await page.click('[data-action="go-aboutyou"]');
  await answerAboutYouPage1(page);
  await page.click('[data-action="aboutyou-next"]');
  await answerAboutYouPage2(page);
  await page.click('[data-action="aboutyou-next"]');
  await answerAboutYouPage3(page);
  await page.click('[data-action="go-code"]');
  // go-code lands on the 9-screen intro now (Phase 6 Part 3), before the demo. Each intro screen shows its
  // own Kiran line, often with no target (a blanket scrim) that covers "Skip the intro" (not in Kiran's
  // header escape-bar allowlist) until dismissed.
  await dismissKiranIfAny(page);
  if (skipIntro) {
    await page.click('[data-action="intro-skip"]');
  }
  // Landing on the demo screen auto-shows Kiran's "greet" tip (no target, so its scrim covers the whole
  // viewport per KIRAN_SPEC) until dismissed via its own "Next" button.
  await dismissKiranIfAny(page);
  if (!skipDemo) return; // caller wants to stay on (and drive) the demo screen itself -- stop here.
  await page.click('[data-action="demo-skip-link"]');
  // demo-skip-link (and demo-finish) land on Choose a concern now (Phase 6 Part 2), before the chat.
  await dismissKiranIfAny(page);
  if (skipConcern) {
    await page.click('[data-action="concern-skip-flow"]');
  }
  await dismissKiranIfAny(page);
}

module.exports = {
  FILE_URL, openApp, assertNoPageScroll, assertNoDashPunctuation, contrastRatio, parseRgb, completeOnboarding,
  dismissKiranIfAny, dismissAllKiranTips, BACKGROUND_ANSWERS,
  ABOUTYOU_PAGE1_ANSWERS, ABOUTYOU_PAGE2_MULTI, ABOUTYOU_PAGE2_SINGLE, ABOUTYOU_PAGE3_ANSWERS,
  answerAboutYouPage1, answerAboutYouPage2, answerAboutYouPage3,
};
