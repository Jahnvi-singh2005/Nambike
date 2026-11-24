# Fast mode (build now, test later)

Use this for any build prompt tonight. **It overrides the verification steps in that prompt and in CLAUDE.md** until the researcher runs `TEST_PASS.md`.

Do:
- Read `CLAUDE.md`, `KIRAN_SPEC.md` and `docs/VISUAL_STYLE.md` once, then build.
- Follow every design rule (no page scroll, no dashes, STRINGS, Kiran, wellbeing, visual style). Fast mode skips **checking**, not the rules.
- Make one commit per part, with a clear message.
- After each part, open the page once in a headless browser at 1366×768, click through the new screens, and check for console errors and page scroll. Spend at most about 2 minutes on this. If something is broken, fix it.
- At the end, add a short entry to CHANGES.md: 5–10 bullets per part, covering what was built, decisions, and anything left undone.

Do not:
- Run `npm test`, the Playwright suite, axe checks, or the analysis tests.
- Write or update test files. Instead, list what tests are needed under "Tests owed" at the end of the CHANGES.md entry.
- Take screenshot sets or record videos.
- Write long CHANGES.md write-ups.
- Refactor or tidy code you weren't asked to touch.
