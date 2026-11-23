// Regression tests for PHASE5_PROMPT.md.
'use strict';
const { test, expect } = require('@playwright/test');
const { openApp, completeOnboarding, assertNoPageScroll, dismissAllKiranTips, BACKGROUND_ANSWERS,
  answerAboutYouPage1, answerAboutYouPage2, answerAboutYouPage3 } = require('./helpers');

test.describe('Phase 5 item 2: About you layout', () => {
  for (const vp of [{ width: 1366, height: 768 }, { width: 1280, height: 720 }]) {
    test(`content spreads from below the heading to the bottom of the viewport, no scroll, at ${vp.width}x${vp.height}`, async ({ page }) => {
      await page.setViewportSize(vp);
      await openApp(page);
      await page.check('input[data-root="consent"]');
      await page.click('[data-action="go-aboutyou"]');
      await assertNoPageScroll(page);
      const positions = await page.evaluate(() => {
        const cont = document.querySelector('[data-action="aboutyou-next"]').getBoundingClientRect();
        const heading = document.querySelector('.aboutyou-content h1').getBoundingClientRect();
        const lastQuestion = document.querySelectorAll('.aboutyou-content .field');
        const last = lastQuestion[lastQuestion.length - 1].getBoundingClientRect();
        return { headingBottom: heading.bottom, contTop: cont.top, lastQuestionBottom: last.bottom, vh: window.innerHeight };
      });
      // Continue sits near the bottom of the viewport, not bunched up right under the heading -- the
      // whole point of spreading content across the available height instead of packing it at the top.
      expect(positions.contTop).toBeGreaterThan(positions.vh * 0.75);
      expect(positions.lastQuestionBottom).toBeGreaterThan(positions.headingBottom + positions.vh * 0.3);
    });
  }

  test('text is one step larger than the shared defaults (field labels, chip options)', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    const sizes = await page.evaluate(() => ({
      label: parseFloat(getComputedStyle(document.querySelector('.aboutyou-content .field label')).fontSize),
      chip: parseFloat(getComputedStyle(document.querySelector('.aboutyou-content .chip')).fontSize),
    }));
    expect(sizes.label).toBeGreaterThanOrEqual(16);
    expect(sizes.chip).toBeGreaterThanOrEqual(15);
  });
});

test.describe('Shared root cause fix: persistent letters/Kiran layers', () => {
  test('the letters canvas is the same DOM node, and its frame counter keeps increasing without resetting, across 10 About you option clicks', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    await page.waitForTimeout(300);
    const identityBefore = await page.evaluate(() => {
      window.__lettersNode = document.getElementById('lettersLayer');
      return { count: document.querySelectorAll('#lettersLayer').length, frame: lettersLayerApi.frameCount() };
    });
    expect(identityBefore.count).toBe(1);
    const answers = [...BACKGROUND_ANSWERS, ['gender', 'Man'], ['gender', 'Non-binary'],
      ['gender', 'Prefer not to say'], ['gender', 'Woman'], ['gender', 'Man']];
    for (const [path, val] of answers.slice(0, 10)) {
      await page.click(`[data-action="pick-answer"][data-path="${path}"][data-val="${val}"]`);
      await page.waitForTimeout(30);
    }
    const identityAfter = await page.evaluate(() => ({
      sameNode: document.getElementById('lettersLayer') === window.__lettersNode,
      count: document.querySelectorAll('#lettersLayer').length,
      frame: lettersLayerApi.frameCount(),
    }));
    expect(identityAfter.sameNode).toBe(true);
    expect(identityAfter.count).toBe(1);
    expect(identityAfter.frame).toBeGreaterThan(identityBefore.frame);
  });

  test('picking an age/region/background option patches only that control, not a full re-render', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    // Mark the Continue button node so we can tell whether render() replaced it.
    await page.evaluate(() => { document.querySelector('[data-action="aboutyou-next"]').dataset.marker = 'untouched'; });
    await page.click('[data-action="pick-age"][data-val="25-34"]');
    const marker = await page.evaluate(() => document.querySelector('[data-action="aboutyou-next"]').dataset.marker);
    expect(marker).toBe('untouched'); // still the same node -- a full render() would have rebuilt it
    const pressed = await page.evaluate(() => document.querySelector('[data-action="pick-age"][data-val="25-34"]').getAttribute('aria-pressed'));
    expect(pressed).toBe('true');
  });
});

test.describe('Phase 5 item 1: letters -- even spread, acting as a frame', () => {
  test('glyph rest positions are evenly distributed across a 6x4 grid of the frame area (outside the panel)', async ({ page }) => {
    await openApp(page);
    await page.waitForTimeout(500);
    const grid = await page.evaluate(() => lettersLayerApi.debugParticles());
    expect(Array.isArray(grid)).toBe(true);
    const panel = await page.evaluate(() => {
      const r = document.querySelector('.welcome-content').getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    });
    const vw = page.viewportSize().width, vh = page.viewportSize().height;
    const cols = 6, rows = 4, cellW = vw / cols, cellH = vh / rows;
    const counts2 = Array.from({ length: rows }, () => Array(cols).fill(0));
    // A cell counts as "in the frame area" only if it has NO overlap at all with the panel -- a cell
    // straddling the panel's edge is mostly covered by the panel by construction, so comparing its (tiny,
    // expected) glyph count against a fully-open cell's would be comparing apples to oranges, not a real
    // uniformity problem.
    const frameCells = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx0 = c * cellW, cy0 = r * cellH, cx1 = cx0 + cellW, cy1 = cy0 + cellH;
        const noOverlap = cx1 <= panel.left || cx0 >= panel.right || cy1 <= panel.top || cy0 >= panel.bottom;
        if (noOverlap) frameCells.push([r, c]);
      }
    }
    for (const p of grid) {
      const c = Math.min(cols - 1, Math.max(0, Math.floor(p.x / cellW)));
      const r = Math.min(rows - 1, Math.max(0, Math.floor(p.y / cellH)));
      counts2[r][c]++;
    }
    const frameCounts = frameCells.map(([r, c]) => counts2[r][c]);
    const mean = frameCounts.reduce((a, b) => a + b, 0) / frameCounts.length;
    for (const n of frameCounts) {
      expect(n).toBeGreaterThanOrEqual(mean * 0.5);
      expect(n).toBeLessThanOrEqual(mean * 1.5);
    }
  });

  test('glyphs never rest inside the content panel, only in the border band around it', async ({ page }) => {
    await openApp(page);
    await page.waitForTimeout(500);
    const result = await page.evaluate(() => {
      const panel = document.querySelector('.welcome-content').getBoundingClientRect();
      const pts = lettersLayerApi.debugParticles();
      const inside = pts.filter((p) => p.x > panel.left && p.x < panel.right && p.y > panel.top && p.y < panel.bottom);
      return { total: pts.length, inside: inside.length };
    });
    expect(result.total).toBeGreaterThan(20);
    expect(result.inside).toBe(0);
  });

  test('glyphs re-sample on resize', async ({ page }) => {
    await openApp(page);
    await page.waitForTimeout(500);
    const before = await page.evaluate(() => lettersLayerApi.debugParticles().length);
    await page.setViewportSize({ width: 1024, height: 700 });
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => {
      const panel = document.querySelector('.welcome-content').getBoundingClientRect();
      const pts = lettersLayerApi.debugParticles();
      return { count: pts.length, inside: pts.filter((p) => p.x > panel.left && p.x < panel.right && p.y > panel.top && p.y < panel.bottom).length };
    });
    expect(after.count).toBeGreaterThan(10);
    expect(after.inside).toBe(0);
    expect(after.count).not.toBe(before); // genuinely re-sampled for the new size, not left stale
  });
});

// Item 3's required tests: capture Kiran's bounding box every 16ms during an entrance and a move, and
// confirm he's a single persistent node across the whole multi-tip demo sequence.
// Samples run entirely in-page via requestAnimationFrame so the ~16ms cadence is real (a Node-side poll
// loop has enough round-trip overhead per call that the actual interval between samples would be far
// longer than 16ms, which both under-counts samples and makes ordinary mid-animation movement look like
// a "jump"). Sampling is started BEFORE the action that triggers the animation (a separate "start" call,
// not chained after the click), so the whole transition -- including its very first frames -- is caught;
// starting it only after awaiting the click risks missing or truncating the window entirely.
async function startKiranSampling(page, ms) {
  await page.evaluate((duration) => {
    window.__kiranSamples = [];
    const end = performance.now() + duration;
    function tick() {
      const el = document.getElementById('kiranOverlay');
      // Skip frames while the overlay is still parked (visibility:hidden, off-screen at y:-9999) waiting
      // to mount -- those aren't part of the entrance animation itself, and recording one right before the
      // mount would register a bogus one-frame "jump" from the parked y to the real position.
      if (el && getComputedStyle(el).visibility !== 'hidden') {
        const r = el.getBoundingClientRect();
        window.__kiranSamples.push({ x: r.x, y: r.y });
      }
      if (performance.now() < end) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }, ms);
}
async function collectKiranSamples(page, ms) {
  await page.waitForTimeout(ms + 100);
  return page.evaluate(() => window.__kiranSamples);
}

function assertMonotonicNoJump(samples, label) {
  expect(samples.length, `${label}: need at least a few samples`).toBeGreaterThan(3);
  let dir = null;
  for (let i = 1; i < samples.length; i++) {
    const dx = samples[i].x - samples[i - 1].x;
    if (dx !== 0) {
      if (dir === null) dir = Math.sign(dx);
      else expect(Math.sign(dx), `${label}: x reversed direction at sample ${i}`).toBe(dir);
    }
    if (i > 1) {
      // Euclidean displacement, not just the x delta -- a glide whose target happens to share the same x
      // as the start (e.g. a purely vertical move) must still be checked for smoothness.
      const dy = (samples[i].y ?? 0) - (samples[i - 1].y ?? 0);
      const dist = Math.hypot(dx, dy);
      expect(dist, `${label}: frame-to-frame jump at sample ${i}`).toBeLessThanOrEqual(60);
    }
  }
}

test.describe('Phase 5 item 3: Kiran motion', () => {
  test('entrance: x position changes monotonically with no frame-to-frame jump larger than 60px (after the first frame)', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    await answerAboutYouPage1(page);
    await page.click('[data-action="aboutyou-next"]');
    await answerAboutYouPage2(page);
    await page.click('[data-action="aboutyou-next"]');
    await answerAboutYouPage3(page);
    // Start sampling BEFORE triggering the entrance, so its very first frames (starting off-screen left)
    // are caught rather than missed in the round-trip to click "Continue".
    await startKiranSampling(page, 500);
    await page.click('[data-action="go-code"]');
    const samples = await collectKiranSamples(page, 500);
    assertMonotonicNoJump(samples, 'entrance');
    // Kiran actually arrived somewhere on screen, not stuck off-screen.
    expect(samples[samples.length - 1].x).toBeGreaterThan(-100);
  });

  test('move between two tips at different positions: x changes monotonically with no frame-to-frame jump larger than 60px', async ({ page }) => {
    // The demo's own "Next"-chained tips (greet/ack/technique/handoff) all happen to share the same
    // fallback anchor (the primary control for the current demo phase), so advancing between THEM is a
    // same-position cross-fade, not a move -- not useful for this test. The template walkthrough's
    // "walk-promptbox" (target #chatInputRow) -> "walk-example" (target .example-card) step pair, part of
    // the SAME kiranSequence, is a real same-sequence glide between two different targets.
    await openApp(page);
    await completeOnboarding(page); // demo skipped, lands on chat; dismisses the landing walkthrough tips
    await dismissAllKiranTips(page);
    await page.click('[data-action="toggle-templates"]');
    await dismissAllKiranTips(page); // walk-templates, if shown
    await page.click('[data-action="pick-template"][data-id="story"]'); // has both slots and an example
    await page.locator('.kiran-speechbubble').waitFor({ state: 'visible' });
    await page.waitForTimeout(400); // let the entrance/cross-fade into walk-promptbox settle
    const activeId = await page.evaluate(() => S.kiranActive && S.kiranActive.id);
    expect(activeId).toBe('walk-promptbox');
    const startBox = await page.locator('#kiranOverlay').boundingBox();
    const reduced = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
    await startKiranSampling(page, 450);
    await page.click('.kiran-speechbubble [data-action="kiran-close"]'); // advances to walk-example, same sequence
    const samples = await collectKiranSamples(page, 450);
    // Per KIRAN_SPEC's reduced-motion rule, there is no glide at all under reduced motion -- Kiran simply
    // snaps to the new position, so the smoothness assertion below doesn't apply there.
    if (!reduced) assertMonotonicNoJump(samples, 'move');
    const endActiveId = await page.evaluate(() => S.kiranActive && S.kiranActive.id);
    expect(endActiveId).toBe('walk-example'); // genuinely advanced within the same sequence, not dismissed
    const endBox = samples[samples.length - 1];
    expect(Math.abs(endBox.x - startBox.x) + Math.abs(endBox.y - startBox.y)).toBeGreaterThan(5); // actually moved
  });

  test('Kiran stays mounted (no unmount) across the whole multi-tip demo walkthrough sequence', async ({ page }) => {
    await openApp(page);
    await completeOnboarding(page, { skipDemo: false });
    await page.locator('.kiran-speechbubble').waitFor({ state: 'visible' });
    let sawBubble = false, everUnmountedMidSequence = false;
    for (let i = 0; i < 6; i++) {
      const bubbleCount = await page.locator('.kiran-speechbubble').count();
      expect(bubbleCount, 'kiran bubble node must never be removed from the DOM').toBe(1);
      const active = await page.evaluate(() => !!S.kiranActive);
      if (active) sawBubble = true;
      if (!active) break;
      const kiranBtn = page.locator('.kiran-speechbubble [data-action]').first();
      if (await kiranBtn.count()) {
        await kiranBtn.click();
        await page.waitForTimeout(150);
      } else break;
    }
    expect(sawBubble).toBe(true);
    expect(everUnmountedMidSequence).toBe(false);
  });
});
