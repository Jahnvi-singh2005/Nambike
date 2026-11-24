# Nambike — fixes from reviewing the autonomous-queue branch

Read `CLAUDE.md` and `KIRAN_SPEC.md`. Work on `main` (after the merge). Make **one commit per numbered item**. Add an entry for each fix to `## Review fixes` in CHANGES.md. Keep `npm test` green, and add a Playwright test for every fix.

1. **Help & leave and Skip must always be clickable, even while Kiran is speaking.** Kiran's scrim (z-index 200) covers the whole page, including the header (z-index 30) and the demo's "Skip, I've done this before" button. A tester who is upset can't reach Help & leave until they dismiss Kiran.
   - Keep Help & leave, Finish and Skip above the scrim, undimmed and clickable.
   - Add a test: with a Kiran tip open, clicking Help & leave opens the help panel in one click, and clicking Skip leaves the demo in one click.
2. **Kiran's greeting bubble covers the demo prompt box** at 1366×768. Tips with no target must still avoid covering the main interactive element on screen; apply the no-overlap rule to the screen's primary control too.
3. **Make the participant code screen match the welcome and About you screens.** It still has the old centred card and the "Together we build Trust" tagline.
4. **Add Playwright tests for Tasks 6 and 7,** which currently have none:
   - level unlock after a flag, and after 3 attempts with "Move on"
   - "I know this already, go to free mode"
   - the example card fading across levels
   - rotation groups producing different optional-question subsets for different codes
   - adaptive stop triggering on short or fast answers
5. **Take fresh screenshots of every screen** at 1366×768 into `screenshots/review/`, after all fixes. The Phase 3.1 screenshots were never taken.
