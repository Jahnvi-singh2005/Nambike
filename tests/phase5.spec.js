// Regression tests for PHASE5_PROMPT.md.
'use strict';
const { test, expect } = require('@playwright/test');
const { openApp, assertNoPageScroll, BACKGROUND_ANSWERS } = require('./helpers');

test.describe('Phase 5 item 2: About you layout', () => {
  for (const vp of [{ width: 1366, height: 768 }, { width: 1280, height: 720 }]) {
    test(`content spreads from below the heading to the bottom of the viewport, no scroll, at ${vp.width}x${vp.height}`, async ({ page }) => {
      await page.setViewportSize(vp);
      await openApp(page);
      await page.check('input[data-root="consent"]');
      await page.click('[data-action="go-aboutyou"]');
      await assertNoPageScroll(page);
      const positions = await page.evaluate(() => {
        const cont = document.querySelector('[data-action="go-code"]').getBoundingClientRect();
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

  test('picking an age/region/background option patches only that control, not a full re-render', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    // Mark the Continue button node so we can tell whether render() replaced it.
    await page.evaluate(() => { document.querySelector('[data-action="go-code"]').dataset.marker = 'untouched'; });
    await page.click('[data-action="pick-age"][data-val="25-34"]');
    const marker = await page.evaluate(() => document.querySelector('[data-action="go-code"]').dataset.marker);
    expect(marker).toBe('untouched'); // still the same node -- a full render() would have rebuilt it
    const pressed = await page.evaluate(() => document.querySelector('[data-action="pick-age"][data-val="25-34"]').getAttribute('aria-pressed'));
    expect(pressed).toBe('true');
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
    const answers = [...BACKGROUND_ANSWERS, ['aiUseFreq', 'Never'], ['aiUseFreq', 'Daily'], ['aiUseFreq', 'Weekly'],
      ['aiUseFreq', 'Monthly'], ['aiUseFreq', 'A few times a year']];
    for (const [key, val] of answers.slice(0, 10)) {
      await page.click(`[data-action="pick-background"][data-key="${key}"][data-val="${val}"]`);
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
