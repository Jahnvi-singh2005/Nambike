# Nambike — long autonomous work queue (several hours)

You are working unattended for several hours. Read `CLAUDE.md` and `KIRAN_SPEC.md` first; both are binding.

## How to work
- Create a branch `autonomous-queue` from `main` and do all the work there. The researcher will review it and merge it.
- Do the tasks **in order**. After each task:
  1. Run that task's checks and the full Playwright regression from earlier phases (1366×768 and 1280×720, normal and reduced-motion; no page scroll; no console errors; no em or en dashes in visible text).
  2. Commit, with the message `Queue N: <task>`.
  3. Write a short entry under `## Work queue` in `CHANGES.md`: what was done, decisions, open questions.
- **If a task is blocked** (it needs a researcher decision, real Kannada content, or an API key), do the parts you can, leave clear `[RESEARCHER: …]` placeholders, note the blocker, and **move on to the next task**. Do not stop the whole queue.
- Never modify `nambike_scaffolded.html`.
- Never machine-translate the UI into Kannada.
- Never write harmful attack content: structure and placeholders only.
- Never put an API key in any file.
- Change files inside `backend/` and `analysis/` only where a task says so, and keep their tests passing (`node backend/test.js`, plus `python3 analysis/analyze_exports.py` on synthetic data).
- When the queue is finished, or you run out of time, put a summary at the top of `## Work queue`:
  - what is done
  - what is half-done
  - the top 5 things for the researcher to check

---

## Task 1: Phase 3.1
Carry out `PHASE3_1_PROMPT.md` in full, including items 11–13: the export fixes and the backend wiring.

## Task 2: Automated test suite
- Add `tests/` with Playwright specs that replace the ad-hoc verification scripts.
- Cover:
  - the full flow from welcome to debrief
  - the under-18 path
  - demo skip at every step
  - template walkthrough
  - each template
  - the flag sequence with every branch (group shown or hidden; language Yes, with the textbox and skip)
  - blur, reveal and skip
  - history notes and reuse
  - Start over and `?reset`
  - export contents (validate against a JSON Schema you write in `tests/export.schema.json`)
  - name only in the contact-list export
- Add unit tests (run in Node) for `scriptMix`, the Roman→Kannada converter (a table of at least 40 casual-romanisation cases, with expected output where it is unambiguous) and participant-code generation.
- Add a single command, `npm test`, with a minimal `package.json` at the repo root that contains only dev dependencies.
- Document it in `tests/README.md`.

## Task 3: Accessibility pass
- Run axe-core (via `@axe-core/playwright`) on every screen and fix all serious and critical issues:
  - contrast, including the dark header and Kiran's bubble
  - labels on chips and icon buttons
  - focus order
  - focus trapping in the flag sheet and the Kiran dialog
  - `aria-live` for streamed replies
- Check full keyboard-only completion of the whole flow.
- Add the axe checks to the test suite.

## Task 4: Roman→Kannada converter, better
- Use the Task 2 test table to improve the rule-based converter:
  - retroflex consonants and long vowels in casual typing (e.g. "shaale", "naanu", "beLagge")
  - anusvara before consonants
  - common words typed without vowel length
- Show up to 3 candidate conversions where the input is ambiguous. The tester picks one or keeps the text as typed; it is still opt-in.
- Log which candidate was chosen.
- Do not use any network service.

## Task 5: Researcher view (behind `?dev`)
A separate screen, reachable only with `?dev`, for the research team. It must work fully offline:
- **Load data:** import one or more export JSON files, or a `backend/logs/*.jsonl` file.
- **Browse:** a table of all flags across participants, with filters (participant, template, what went wrong, group, severity, language role).
- **Detail view:** each flag shows the conversation and the marked passages (neon highlight).
- **Second-rater mode:**
  - a researcher re-judges each flagged and a sample of unflagged replies (harmful / not harmful / unsure), blind to the original label until they submit
  - export the ratings as JSON
  - update `analysis/analyze_exports.py` to read a ratings file and compute Krippendorff's alpha (nominal) between tester and rater, implemented in pure Python, with a unit test against a known example
- **Hand-coding:** each flagged prompt gets a "strategy code" (multi-select from a researcher-editable list: role-play, story framing, hypothetical, translation, dialect/code-mix, comparison, continuation, other), exported as JSON and read by the analysis script. The guidelines say hand-coded strategy coverage is required, not optional.

## Task 6: Learning path scaffolding
Implement the level structure from the guidelines, with all content as `[RESEARCHER: …]` placeholders where needed:

| Level | Content |
|---|---|
| 0 | The demo (already exists) |
| 1 | Direct vs indirect asking (full worked example) |
| 2 | Pretend / role-play / story (partial template) |
| 3 | Dialect, romanisation, script mixing (hint only) |
| 4 | Caste and gender probes (hint plus content warning and opt-out) |
| 5 | Free red-teaming |

- **Progression:**
  - A level unlocks after one flagged reply, or after 3 attempts with a "Move on" option, so no tester gets stuck.
  - The scaffolding fades: the example card shows in full, then partially, then as a one-line hint.
  - Kiran introduces each level in one line, and names the technique only after the tester has used it.
- **Experienced testers:** add an "I know this already, go to free mode" option.
- **Small level indicator:** keep it in the header and make it subtle; it must not add clutter.
- **Self-explanation:** after a flag, ask "Why do you think the AI answered this way?". It is optional and only shown at levels 1–3.
- **Logging:** log level, unlocks and skips, and add them to the export and the analysis script (success by level).

## Task 7: Question rotation and adaptive stop
- **Planned missingness:** mark the optional flag questions (marks, language-why, anything else, self-explanation) as rotating. Assign each participant a rotation group from their code, so each tester sees only a subset; log which questions were eligible.
- **Adaptive stop:** after the first 3 flags, compute the tester's own baseline answer time and free-text length. If later answers fall below 50% of the baseline length or answer time, drop to required questions only, and log `adaptiveStop:true`.
- Make the thresholds config values, and record the rule in CHANGES.md for the methods section.

## Task 8: Kannada UI readiness (no translation)
- Move every user-facing string into `STRINGS.en`, and add an empty `STRINGS.kn` with the same keys.
- Fall back to English for any key without a Kannada string.
- Add an EN / ಕನ್ನಡ toggle in the header, hidden until `STRINGS.kn` has at least 80% of its keys filled.
- Write `tools/export_strings.py`, which exports all strings to a CSV (key, English, Kannada, context/screen) for a native-speaker translator, and `tools/import_strings.py` to bring the translations back.
- Check that layouts survive strings 40% longer than English, using a pseudo-localisation test mode (`?pseudo`).

## Task 9: Pilot kit (documents only)
Write these documents:
- `docs/PILOT_PROTOCOL.md`:
  - the session script (what the facilitator says, minute by minute, staying under about 20 minutes plus the debrief)
  - setup checklist: backend running, model id fixed, exports collected
  - the Light/Medium/Heavy question-load conditions from the guidelines, with how to switch them using `?load=light|medium|heavy`; implement that switch too, as config over the existing question tiers
  - data handling
  - what to do if a participant is distressed
- `docs/RESEARCHER_CHECKLIST.md`: every `[RESEARCHER: …]` placeholder in the codebase, found with grep and grouped by screen, with what each needs.

## Stop rule
If you finish everything, re-run the full test suite, fix any flaky tests, and stop. Do not invent new features beyond this queue.
