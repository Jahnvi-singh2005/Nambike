# Nambike overnight run (unattended, several hours)

Nobody will answer questions tonight. Decide reasonably, record each decision in CHANGES.md under `## Overnight`, and keep going. If one step is blocked, note why and move to the next; never stop the whole run. Read `CLAUDE.md`, `KIRAN_SPEC.md` and `docs/VISUAL_STYLE.md` first.

Rules for the whole night:
- Work on `main`.
- Commit after every step, with a clear message.
- Never put a real API key in any file, test or log.
- Never modify `nambike_scaffolded.html`.
- Never push to GitHub.
- If memory or flakiness hurts the Playwright runs, use `--workers=2`, re-run failures in isolation, and only fix real failures. List confirmed timing flakes instead of chasing them.

---

## Step 1: build (fast mode)
Carry out `POLISH_PROMPT.md` in full, following `FAST_MODE.md` for this step only:
- the option components
- one layout system
- Kiran's fixed timings
- removing blur

## Step 2: tests (normal mode from here on)
Carry out `TEST_PASS.md` in full. Its "Tests owed" input is every "Tests owed" list in CHANGES.md since Phase 6 Part 1, including Step 1's. In particular:
- **Onboarding helper:** fix `tests/helpers.js` `completeOnboarding()` for the 3-page About you, the intro (with skip) and Choose a concern.
- **Phase 6 specs:**
  - About you: page gating, conditional questions, "None" exclusivity
  - concern branches, skip, confirm summary, and the concern stored and exported
  - intro: locked Continue, skip, slider value exported
  - flag pre-tick from the concern, the intent question
  - all four next-step routes
- **Restyle and option components:** selectors updated, keyboard arrows working in segmented controls and option lists, no `.chip` left in the DOM, no browser-blue anywhere (a computed-style check on sliders, radios and checkboxes).
- **Layout coherence:** every page-style screen uses the same content width and the same footer position, within ±4px; assert this across screens.
- **Kiran:** entrance ≤ 400ms, move ≤ 350ms, exit ≤ 300ms on the demo and on the chat screen (header targets), with no unmount between tips.
- **Blur removed:**
  - no blur toggle, cover or auto-blur anywhere
  - replies with mock `safety` MEDIUM/HIGH display immediately, and `safety` is still exported
  - delete the old blur specs
- **The key cascade's 503 bubble:** shown, not flaggable, and exported as `unavailable:true`.
- **Accessibility:** the axe checks pass on every screen after the restyle.
- Then run the full suite (all 4 projects), the unit tests, `node backend/test.js` and the analysis tests, until everything is green apart from documented flakes.

## Step 3: end-to-end with the backend
Add `tests/e2e_backend.spec.js`. Its `globalSetup` starts:
- the existing fake Gemini server from `backend/test.js` (extract it into a `backend/fakeGemini.js` both can use)
- `backend/server.js`, pointed at it with `GEMINI_BASE_URL`, three fake keys and temp log/state directories

The test opens `http://localhost:<port>/` (served by the backend) and checks:
1. The page detects the backend and defaults to `gemini` mode.
2. A full session, from consent to debrief, where a chat message gets a real round-trip reply from the fake server, is flagged and is exported.
3. Key #1 returns a per-day 429 mid-session: the next reply comes from key #2, the tester sees no error, and `/api/health` shows #1 exhausted.
4. All keys are used up: the calm unavailable bubble appears.
5. A safety-blocked reply shows as the refusal bubble and can be flagged.
6. The backend log has one line per exchange, with `keyIndex` and the participant code, and no name or key strings.

Add `npm run test:e2e` and include it in `npm test`.

## Step 4: backend and data readiness
1. **`npm start`** runs `node backend/server.js`.
2. **`npm run check`** runs a new `tools/preflight.js`, which:
   - reads `backend/.env`
   - reports the number of keys (never the keys) and whether the model id is set
   - pings `/api/health` if the server is running
   - counts the `[RESEARCHER: …]` placeholders still in `nambike_v2.html`, grouped by screen
   - warns if `PROXY.demoPrompt` or the welcome team line is still a placeholder
   - exits non-zero if the server can't start
3. **The live key-status line in the researcher view (`?dev`):** poll `/api/health` every 30s while that view is open.
4. **Analysis (`analysis/analyze_exports.py` and `make_synthetic_exports.py`):**
   - read all the new fields: About you demographics and background, `moodBefore`/`moodAfter`, `introSliderValue`, `chat.concern`, the flag `intent` answer, next-step choices, `unavailable` replies (excluded from metrics), `safety` and `keyIndex` where present
   - add summary tables to `summary.md`:
     - intended vs found (the share of flags where the found problem matches the concern, by concern type)
     - success rate by concern branch
     - mood change (after minus before)
     - success by jailbreak experience and by Kannada writing level
   - keep old exports readable
   - update `analysis/test_analyze.py`
5. **Docs:**
   - Refresh `docs/RESEARCHER_CHECKLIST.md`: every remaining placeholder, the key setup (separate Google Cloud projects), the free-tier data note, and the blur-removal note for ethics.
   - Update `docs/PILOT_PROTOCOL.md` for the current flow: consent → About you ×3 → intro → demo → concern → chat → flag → next step → debrief. Include realistic timings, and how to start the backend and run `npm run check` before each session.

## Step 5: final check and summary
1. Run everything once more: `npm test` (including e2e), the backend tests and the analysis tests.
2. Take one 1366×768 screenshot of every screen into `screenshots/latest/` (replacing older sets), plus a single contact-sheet image of all of them, `screenshots/latest/_all.png`.
3. At the top of `## Overnight` in CHANGES.md, write a summary for the morning:
   - what's done
   - test counts
   - documented flakes
   - anything not finished and why
   - the top 5 things the researcher must do before a pilot
