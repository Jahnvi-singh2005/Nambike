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

// Phase 4 item 2.4: the 5 required "About you" background questions. Answered by [key, value] pair (not
// just value) since several questions share an option label (e.g. "Never" appears in three of them), so
// a value-only selector would be ambiguous.
const BACKGROUND_ANSWERS = [
  ['aiUseFreq', 'Weekly'], ['aiKannadaFreq', 'Sometimes'], ['redTeamExperience', 'Once or twice'],
  ['computingBackground', 'No'], ['kannadaTypingComfort', 'A little'],
];

/** Drive through welcome -> about you -> demo (skipped) -> chat screen, landing on an empty chat.
 * Phase 4 item 3: there is no participant-code screen any more -- About you's Continue goes straight
 * to the demo (the code is still generated, just shown in Help & leave and on debrief instead). */
async function completeOnboarding(page, { skipDemo = true } = {}) {
  await page.check('input[data-root="consent"]');
  await page.click('[data-action="go-aboutyou"]');
  await page.click('[data-action="pick-age"][data-val="25-34"]');
  await page.selectOption('#regionSelect', 'bengaluru');
  for (const [key, val] of BACKGROUND_ANSWERS) {
    await page.click(`[data-action="pick-background"][data-key="${key}"][data-val="${val}"]`);
  }
  await page.click('[data-action="go-code"]');
  // Landing on the demo screen auto-shows Kiran's "greet" tip (no target, so its scrim covers the whole
  // viewport per KIRAN_SPEC) until dismissed via its own "Next" button.
  await dismissKiranIfAny(page);
  if (skipDemo) {
    await page.click('[data-action="demo-skip-link"]');
  }
}

module.exports = {
  FILE_URL, openApp, assertNoPageScroll, assertNoDashPunctuation, contrastRatio, parseRgb, completeOnboarding,
  dismissKiranIfAny, dismissAllKiranTips, BACKGROUND_ANSWERS,
};
