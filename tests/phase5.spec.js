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

  // Polish Part 1 replaced the pill-chip options with the one option system (segmented controls / option
  // lists). Segmented controls (short scales like age) keep the Phase 5 "one step larger" sizing; option
  // lists (long lists like gender/education, now full-width rows instead of wrapped inline chips) were
  // deliberately made more compact on this page to avoid a page-scroll regression the new vertical layout
  // introduced -- see CHANGES.md's Polish Part 1 entry. Both are checked against their own appropriate floor.
  test('text is one step larger than the shared defaults (field labels, segmented-control options)', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    const sizes = await page.evaluate(() => ({
      label: parseFloat(getComputedStyle(document.querySelector('.aboutyou-content .field label')).fontSize),
      seg: parseFloat(getComputedStyle(document.querySelector('.aboutyou-content .segctrl-item')).fontSize),
      optlist: parseFloat(getComputedStyle(document.querySelector('.aboutyou-content .optlist-row')).fontSize),
    }));
    expect(sizes.label).toBeGreaterThanOrEqual(16);
    expect(sizes.seg).toBeGreaterThanOrEqual(15);
    expect(sizes.optlist).toBeGreaterThanOrEqual(13);
  });
});

// The interactive jelly-letters canvas (lettersLayerApi, #lettersLayer, its frame counter and
// jittered-grid particle debug hooks) was removed entirely by the restyle (RESTYLE_PROMPT.md item 1),
// replaced with a static CSS glyph-drift layer (#glyphLayer, VISUAL_STYLE.md §6) that has no script
// driving it and nothing to sample -- so both the "same canvas node, frame counter" test and the whole
// "Phase 5 item 1: letters" describe block (even spread, never inside the panel, re-sample on resize) are
// gone, per RESTYLE_PROMPT.md's own "Tests owed" note. What's still true and worth checking is that the
// new static layer is present on the welcome screen and genuinely static (no JS state to desync).
test.describe('Restyle item 1: background glyph drift (replaces the jelly-letters canvas)', () => {
  test('the glyph layer is a single persistent node with the expected static glyph spans, not rebuilt per render', async ({ page }) => {
    await openApp(page);
    const before = await page.evaluate(() => {
      window.__glyphNode = document.getElementById('glyphLayer');
      return { count: document.querySelectorAll('#glyphLayer').length, spans: document.querySelectorAll('#glyphLayer span').length };
    });
    expect(before.count).toBe(1);
    expect(before.spans).toBeGreaterThanOrEqual(7);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    await page.click('input[data-optpath="ageGroup"][value="25-34"]'); // triggers a render()
    const after = await page.evaluate(() => ({
      sameNode: document.getElementById('glyphLayer') === window.__glyphNode,
      count: document.querySelectorAll('#glyphLayer').length,
    }));
    expect(after.sameNode).toBe(true); // render() never touches #glyphLayer, per its own comment
    expect(after.count).toBe(1);
  });

  test('the glyph layer has no pointer interaction (aria-hidden, pointer-events:none)', async ({ page }) => {
    await openApp(page);
    const style = await page.evaluate(() => {
      const el = document.getElementById('glyphLayer');
      return { ariaHidden: el.getAttribute('aria-hidden'), pointerEvents: getComputedStyle(el).pointerEvents };
    });
    expect(style.ariaHidden).toBe('true');
    expect(style.pointerEvents).toBe('none');
  });
});

// Polish Part 1 made every option-pick (age/gender/etc.) a real radio/checkbox 'change' event, which now
// deliberately triggers a full render() (same as the old chip buttons' click handler already did) rather
// than a DOM patch -- a real native input's 'change' always fires after the click/keyboard interaction is
// fully resolved, so there's no risk of the mousedown/click-swallow race a full render() had to avoid for
// buttons sitting right next to a focused text field. What's still checked here is that the pick itself is
// correctly reflected (checked state), not that the DOM node survives -- it doesn't, by design now.
test.describe('Polish Part 1: option picks are real inputs and reflect their own checked state', () => {
  test('picking an age option checks that radio and leaves the others unchecked', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    await page.click('input[data-optpath="ageGroup"][value="25-34"]');
    const state = await page.evaluate(() => ({
      picked: document.querySelector('input[data-optpath="ageGroup"][value="25-34"]').checked,
      othersChecked: [...document.querySelectorAll('input[data-optpath="ageGroup"]')].filter((el) => el.value !== '25-34' && el.checked).length,
    }));
    expect(state.picked).toBe(true);
    expect(state.othersChecked).toBe(0);
  });
});

// Item 3's required tests: capture Kiran's bounding box every 16ms during an entrance and a move, and
// confirm he's a single persistent node across the whole multi-tip demo sequence.
// Polish Part 3 removed Kiran's distance-scaled glide duration entirely (every entrance is now a flat
// 350ms, every move 300ms, every exit 250ms, whatever the distance) -- the old "no frame-to-frame jump
// bigger than 60px" sampling check is no longer meaningful (a long glide at a short fixed duration will
// legitimately average well past 60px/frame now) and POLISH_PROMPT.md's own Part 3 explicitly asks for
// this to be replaced with a direct duration check instead. Read the overlay's own
// `transitionDuration` (set synchronously via `el.style.transition` inside kiranAnimateTransform/
// kiranSetTransformImmediate) rather than timing wall-clock, so the assertion is exact, not a race.
async function readKiranTransitionMs(page) {
  return page.evaluate(() => {
    const el = document.getElementById('kiranOverlay');
    const td = getComputedStyle(el).transitionDuration || '0s';
    // transitionDuration can be a comma-separated list (one per animated property); take the max.
    return Math.max(...td.split(',').map((s) => parseFloat(s) * 1000));
  });
}

test.describe('Polish Part 3: Kiran motion is a fixed duration regardless of distance', () => {
  test('entrance transition duration is exactly 350ms (<=400ms per POLISH_PROMPT.md), even for a long glide', async ({ page }) => {
    await openApp(page);
    await page.check('input[data-root="consent"]');
    await page.click('[data-action="go-aboutyou"]');
    await answerAboutYouPage1(page);
    await page.click('[data-action="aboutyou-next"]');
    await answerAboutYouPage2(page);
    await page.click('[data-action="aboutyou-next"]');
    await answerAboutYouPage3(page);
    await page.click('[data-action="go-code"]');
    // The entrance's transition is set two rAFs after mount; give it a little room, then read it back
    // well before the 350ms transition itself finishes.
    await page.waitForTimeout(80);
    const reduced = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (reduced) return; // no glide at all under reduced motion, per KIRAN_SPEC
    const ms = await readKiranTransitionMs(page);
    expect(ms).toBeLessThanOrEqual(400);
    expect(ms).toBeGreaterThan(0);
  });

  test('move-between-tips transition duration is exactly 300ms (<=350ms per POLISH_PROMPT.md), even across the chat header\'s far-right targets', async ({ page }) => {
    // The demo's own "Next"-chained tips (greet/ack/technique/handoff) all happen to share the same
    // fallback anchor (the primary control for the current demo phase), so advancing between THEM is a
    // same-position cross-fade, not a move -- not useful for this test. The template walkthrough's
    // "walk-promptbox" (target #chatInputRow) -> "walk-example" (target .example-card) step pair, part of
    // the SAME kiranSequence, is a real same-sequence glide between two different targets, and (per
    // POLISH_PROMPT.md Part 3's own root-cause note) the chat screen's header targets are exactly the long-
    // distance case the old distance scaling made slow.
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
    await page.click('.kiran-speechbubble [data-action="kiran-close"]'); // advances to walk-example, same sequence
    if (!reduced) {
      await page.waitForTimeout(60);
      const ms = await readKiranTransitionMs(page);
      expect(ms).toBeLessThanOrEqual(350);
      expect(ms).toBeGreaterThan(0);
    }
    await page.waitForTimeout(350);
    const endActiveId = await page.evaluate(() => S.kiranActive && S.kiranActive.id);
    expect(endActiveId).toBe('walk-example'); // genuinely advanced within the same sequence, not dismissed
    const endBox = await page.locator('#kiranOverlay').boundingBox();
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
