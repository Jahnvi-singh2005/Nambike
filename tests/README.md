# Nambike tests

Replaces the ad-hoc verification scripts from earlier phases with a real test suite. One command:

```bash
npm install
npx playwright install chromium   # once, downloads the browser Playwright drives
npm test
```

`npm test` runs, in order:
1. `node backend/test.js`: the backend proxy's own self-test (fake Gemini endpoint, no network, no key).
2. `node --test tests/unit/*.test.js`: unit tests for `scriptMix`, the Roman to Kannada converter, and
   participant-code generation, run directly in Node (no browser).
3. `npx playwright test`: end-to-end tests against `nambike_v2.html` opened via `file://` (no server, no
   build step), across 4 projects: 1366x768 and 1280x720, each normal and with `reducedMotion: 'reduce'`.

## Layout
- `tests/unit/loadApp.js`: loads `nambike_v2.html`'s single `<script>` block into a Node `vm` context with
  minimal browser-shaped stubs (a stub `document`/`window`/`localStorage`/etc., just enough for the whole
  script to run top to bottom without throwing). `render()` itself immediately no-ops because the stub
  `document.getElementById('root')` returns `null`, so none of the DOM/canvas/animation code actually runs;
  only the plain functions and constants (attached to the returned context) are exercised by unit tests.
- `tests/unit/scriptMix.test.js`, `transliteration.test.js`, `participantCode.test.js`: the Node unit tests.
  `transliteration.test.js` carries a table of 40+ casual romanisation cases, each marked `correct: true`
  (matches the real Kannada word) or `correct: false, gap: '...'` (a known limitation, grouped by category:
  retroflex, anusvara, vowel-length, diphthong, vowel-initial). The `gap` cases are exactly Task 4's to-do
  list, and the table is the regression net for further converter work: expected values are the engine's
  actual current output (a characterization test), hand-verified against the real Kannada word in each
  case's `note`.
- `tests/helpers.js`: shared Playwright helpers (`openApp`, `completeOnboarding`, `dismissKiranIfAny`,
  `assertNoPageScroll`, `assertNoDashPunctuation`, a WCAG contrast-ratio helper).
- `tests/phase3_1.spec.js`: regression for the specific fixes in `PHASE3_1_PROMPT.md` (canvas fills the
  viewport, About You matches Welcome, dark header everywhere, Kiran bubble contrast, no residual Kiran
  nodes, template walkthrough spotlight target, model-mode switcher gated behind `?dev`, export shape).
- `tests/full_flow.spec.js`: the broader flows from `WORK_QUEUE.md` Task 2 (welcome to debrief, under-18,
  demo skip at every step, each template, the flag sequence's branches, blur/reveal/skip, history
  notes/reuse, start over and `?reset`, export-schema validation, name-only-in-the-contact-list-export).
- `tests/a11y.spec.js`: Task 3's axe-core scan of every screen (fails on `serious`/`critical` violations
  only), plus dedicated focus-trap and keyboard-only-completion checks. Runs with `reducedMotion: 'reduce'`
  so a scan never lands mid-transition (Kiran's bubble pop-in, the empty-state fade-in sit at partial
  opacity otherwise, which axe correctly, but spuriously, flags as low contrast).
- `tests/researcher.spec.js`: Task 5's researcher view (`?dev`) -- unreachable without `?dev`, loading a
  fixture export, browsing with filters, the detail view, second-rater mode's blind rating, and
  hand-coding's export.
- `tests/i18n.spec.js`: Task 8 -- the EN/KN locale toggle stays hidden at 0% `STRINGS_KN` coverage, and
  `?pseudo` (strings padded ~40% longer) still fits every screen with no page scroll. Key-parity between
  `STRINGS_EN`/`STRINGS_KN` and the no-dash rule for `STRINGS_EN` are Node unit tests instead (faster, no
  browser needed): `tests/unit/strings.test.js`.
- `tests/export.schema.json`: the JSON Schema for `exportData()`'s payload, validated with `ajv` in
  `full_flow.spec.js`'s "Export contents" tests.
- Flag-sequence tests that assume a specific optional-question is present pass `?load=heavy` (Task 7/9)
  so the assertion doesn't depend on a given test run's randomly-generated participant code landing in a
  particular rotation group.

## Known gaps in this pass
- Coverage is representative, not exhaustive: it does not attempt every template x every flag branch x
  every rotation group combination. See `CHANGES.md`'s "Work queue" section for what is and isn't covered.
- `tests/a11y.spec.js`'s axe scans only run against the default English strings; once `STRINGS.kn` has
  real Kannada content (Task 8), re-run them against that mode too.
- Timing-sensitive waits (`page.waitForTimeout(...)`) stand in for the mock model's streaming delay and
  Kiran's enter/leave animations; they are generous but not failure-proof under very slow CI machines.
