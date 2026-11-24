# Test pass (run once, after tonight's build prompts)

Read `CLAUDE.md`. Fast-mode building has left tests out of date. Bring the suite back to green.

1. Collect every "Tests owed" list from CHANGES.md since the last green run. Write those tests and update the old specs that the new flow broke (About you pages, Choose a concern, intro, flag sheet, restyle selectors, removed jelly letters).
2. Run quickly first: `npx playwright test --project=<the 1366x768 normal-motion project> --workers=4`, plus `node --test tests/unit/*.test.js`, `node backend/test.js` and the analysis tests. Fix the real failures.
3. Then run the full suite once (all 4 projects). Re-run any failures in isolation. Fix the real ones, and list confirmed timing flakes in CHANGES.md without chasing them.
4. Take one screenshot of every screen at 1366×768 into `screenshots/latest/`, replacing older sets.
5. Commit as `Test pass: …`, and add a short CHANGES.md entry with pass counts and any open issues.
