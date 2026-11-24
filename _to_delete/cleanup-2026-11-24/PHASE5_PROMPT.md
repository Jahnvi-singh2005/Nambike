# Nambike — Phase 5: smooth rendering, letters as a frame, Kiran motion

Before you start:
1. Check you're on `main` and that it already includes the `autonomous-queue` work. If it doesn't, stop and say so in CHANGES.md.
2. Read `CLAUDE.md` and `KIRAN_SPEC.md`.

How to work:
- One commit per numbered item, with a Playwright test for each.
- Record decisions under `## Phase 5` in CHANGES.md.
- Save fresh screenshots to `screenshots/phase5/`.
- Also record a short **Playwright video** of the demo (`recordVideo`) to `screenshots/phase5/demo.webm`, so the researcher can watch Kiran's motion.

## Shared root cause (fix this first)
`render()` rebuilds `#root.innerHTML` on every interaction. That causes two problems:
- The letters canvas is destroyed and recreated, so the background visibly "reloads" whenever a chip or option is clicked.
- Kiran's overlay is rebuilt, so its entrance animation restarts and its position is recomputed from scratch.

**Fix:**
- Mount two persistent layers once, **outside `#root`**: `#lettersLayer` (the canvas) and `#kiranLayer`. `render()` must never touch them; screens only tell them what to do (show or hide the letters and set the content rectangle; say, move or leave for Kiran).
- On "About you", selecting a chip or option updates only the affected elements (`aria-pressed`, the selected class, the Continue button's enabled state). There is no full re-render.
- Test that the canvas element is the same DOM node, and that its animation frame counter keeps increasing without resetting, across 10 option clicks.

## 1. Letters: even spread, acting as a frame
1. **Uniform distribution.** Place glyph rest positions with Poisson-disk sampling (Bridson's algorithm) or a jittered grid, never plain `Math.random`. Use a minimum spacing scaled to the viewport, e.g. about 70px at 1366×768.
   - Each glyph drifts only within a small radius of its own rest point (spring back), so clusters can't form over time.
   - Re-sample on resize.
   - Test: split the frame area into a 6×4 grid; every cell that lies inside the frame area holds a glyph count within ±50% of the mean.
2. **Frame, not wallpaper.** On "About you", and also on welcome, the letters live only in a **border band** around the main content panel, never inside it.
   - The content panel is the central area the questions occupy. It gets a clean, solid, very light background so the questions read cleanly. Use a soft edge or fade, not a heavy bordered card.
   - The letters fill the band between the panel edge and the viewport edge. The pointer jelly effect still works inside the band.
   - Glyphs pushed by the pointer must never enter the panel; clamp them at the panel's margin.
   - Expose the panel rectangle from each screen to the letters layer, so the band adapts when the layout changes.

## 2. About you layout
- Keep the two columns, but spread the content evenly from below the heading to the bottom of the viewport. Use the height (e.g. CSS grid rows with `align-content:space-evenly`) instead of packing everything at the top.
- Make all text one step larger: body/labels about 16–17px, question labels about 17–18px, options about 16px, dropdowns and buttons to match.
- **No page scroll** at 1366×768 and 1280×720, with the new background questions included. Assert it in tests.
- Continue stays bottom-right of the panel.

## 3. Kiran's motion
What the researcher sees as "weird" comes from three things in the current code:
- **Wrong entrance:** the entrance keyframe always slides from `translateX(-170px)`, but `positionKiranOverlay()` places Kiran next to the target, which can be mid-screen or top-right. Kiran pops in near the target and jerks 170px, instead of entering from the left edge.
- **A visible jump:** the overlay first renders at `left:24px; top:50%`, then jumps to the computed position.
- **Re-animation:** every re-render replays the entrance.

Required behaviour, which also goes into KIRAN_SPEC.md:
1. **One entrance per sequence.** Kiran enters once, from just off the **left edge of the viewport**, gliding to the first position with `transform: translate` (about 350ms, `cubic-bezier(.2,.8,.2,1)`). It stays on screen for the whole sequence of tips.
2. **Moving between tips:** if the next tip's position differs, Kiran **glides** there (about 300ms, ease-in-out). No exit and re-entry, and no teleporting. If the position is the same, only the bubble text cross-fades (about 150ms).
3. **One exit per sequence:** when the sequence ends, the bubble fades first, then Kiran glides off to the left edge (about 250ms, ease-in).
4. **Compute the position before the first paint.** Measure the bubble and target off-screen or invisible, then start the animation from the left edge to the computed point. There must be no initial frame at the default spot.
5. Animate only `transform` and `opacity`, never `left`/`top`.
   - No bounce, no overshoot, no scale-up of the figure.
   - The bubble may scale from 0.96 to 1 with a fade.
   - Kiran's figure stays the same size throughout.
6. **Reduced motion:** no gliding; Kiran fades in and out at the final position (100ms or less).
7. **Tests:**
   - Capture Kiran's bounding box every 16ms during an entrance and a move. The x position must change monotonically, with no frame-to-frame jump larger than 60px after the first frame.
   - Kiran is present for the whole multi-tip demo sequence, with no unmount between tips.
