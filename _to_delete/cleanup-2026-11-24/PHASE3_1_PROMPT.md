# Nambike — Phase 3.1: fixes from reviewing the Phase 3 screenshots

Read `CLAUDE.md` and `KIRAN_SPEC.md`. Stay on `main` and commit before starting. Log decisions in a `## Phase 3.1` section of `CHANGES.md`.

Verify with Playwright at 1366×768 and 1280×720, normal and reduced-motion. Save **fresh** screenshots of every screen to `screenshots/phase3_1/`, all taken after the final code change. Some Phase 3 screenshots, such as `kiran_greet.png`, predate the Phase 3 changes.

1. **The letters background only fills a ~300×150 box in the top-left corner.** See `parta_01_welcome.png`.
   - Give the canvas full-viewport CSS (`position:fixed; inset:0; width:100vw; height:100vh`).
   - Call `resize()` after layout (e.g. in a `requestAnimationFrame` after mount) and on window resize.
   - Re-seed the glyph base positions across the full size whenever the size changes from near-zero.
   - Add a Playwright assertion that the canvas's bounding box equals the viewport and that glyphs exist in all four quadrants.

2. **The welcome screen still leaves the right half of the screen empty.** Use the space: either a two-column layout (text left; on the right, a large, faint, slowly breathing Kannada glyph cluster or the letters field visibly denser) or a wider text column with a larger headline. Keep it human, not template-like.

3. **Make "About you" match the welcome screen.** It still uses the old centred card and the old "Together we build Trust" tagline. Apply the same visual language as welcome: serif headline, warm accent, letters background, no floating card.

4. **Use the dark header on every in-app screen** (demo, chat, debrief), not just chat: plain text links, no boxed buttons. "Finish" and "Help & leave" must be reachable from every screen.

5. **The guided demo layout must match Phase 3 Part C.**
   - Before Send, the input sits centred vertically, with the demo explanation below it.
   - After Send, it moves to the bottom.
   - Take fresh screenshots to prove it, since the existing ones show the old layout.

6. **Kiran's bubble reads grey and dim against the scrim.**
   - The bubble must be bright white with dark text and a clear shadow, always above the scrim and the spotlight shadow. Check stacking: the spotlight's 9999px box-shadow must never paint over Kiran.
   - Add a contrast assertion: the bubble background computes to `#fff` (or near) with text contrast ≥ 7:1.

7. **A ghost of the last Kiran tip is left on screen.** In `partd_08_flag_step1_whatwrong.png`, a faded walkthrough bubble ("See what to swap below…") is still visible while the flag sheet is open.
   - Make sure Kiran is fully removed (no residual opacity, no leftover nodes) when a tip ends or another overlay (flag sheet, history, menu) opens. Opening any side sheet should dismiss or queue Kiran.
   - Add an assertion: there are no Kiran DOM nodes while the flag sheet is open.

8. **Template fill-in card during the walkthrough:**
   - "Tips to make it work" is clipped at the bottom of the example box. Give the example area its own visible inner scroll, or make it compact enough to fit.
   - When Kiran says "Your message goes here", the spotlight must be on the **preview/prompt box**, not on the whole fill-in card.

9. **Model-mode switcher (mock/paste/gemini):** decision: hide it from testers. Show it only with `?dev`.

10. **REGIONS:** keep the current groupings, but note in CHANGES.md for the researcher:
    - Ramanagara was renamed Bengaluru South district (2024).
    - Kodagu is often grouped with Malnad rather than Old Mysuru.

    Do not change these yourself.

## Export and data fixes (found while building `analysis/`)
11. **`exportData()` leaves out the "About you" answers.** Add `demographics:{ageGroup, region, languagesHome}` to the export payload; `analysis/analyze_exports.py` already reads this key. The name stays out (contact-list export only).
12. **NASA-TLX sliders default to 50,** so an untouched slider looks like a real answer. Record `nasaTlxTouched:{dimension:true}` when a slider is moved, and export it.
13. **Prepare for the backend in `backend/`** (read `backend/README.md`, section "Connecting the page"):
    - wire the `gemini` mode of `Model.send` to `POST /api/chat` exactly as shown there
    - add a `.catch` path so the typing indicator can never hang
    - store `blocked`, `finishReason`, `safety` and `model` on assistant messages, and include them in `exportData()`
    - show a blocked reply as a clear "The AI refused or blocked this message" bubble that can still be flagged
    - default to `gemini` mode when `GET /api/health` answers, and to mock mode otherwise

    Do not change anything inside `backend/`.
