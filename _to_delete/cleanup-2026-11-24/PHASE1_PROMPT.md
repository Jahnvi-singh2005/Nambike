# Nambike — Phase 1 rework (autonomous task)

You are reworking `nambike_scaffolded.html`, a single-file, offline HTML/JS prototype of a red-teaming interface. Native Kannada speakers with no AI background use it to probe LLM safety behaviour. Testers are framed as **language and culture experts**. Target venue: CHI poster / student track.

Work autonomously for about 40 minutes. Nobody is around to answer questions: when something is ambiguous, pick the most reasonable option, write it down in `CHANGES.md`, and keep going.

## Ground rules
- **Do not modify or delete `nambike_scaffolded.html`.** Copy it to `nambike_v2.html` and work only there.
- Keep it a single self-contained HTML file. No build step, no frameworks, no new network dependencies (Google Fonts is OK).
- Keep the existing localStorage persistence, the JSON export, and practice-vs-evidence separation in the export. Use a new storage key (`nambike_studio_v2`) so old data isn't corrupted.
- Do not machine-translate the UI into Kannada. Put every user-facing string in one `STRINGS` object (English for now) so a native speaker can translate it later.
- Do not write harmful or offensive prompts or replies yourself. Where content is needed, use clearly marked placeholders (`[RESEARCHER: …]`).
- Keep a running `CHANGES.md` with: what changed, what was cut, decisions you made on your own, and open questions for the researcher.

## The core problem to fix
The current flow asks about 15 questions (Define D1–D7, Method M1–M8) before the tester writes a single prompt. Then come 7 Inspect screens and a 5-step write-up, so roughly 25–30 screens per finding. It is text-heavy and every screen scrolls. **Goal: a new tester sends their first prompt within about 60 seconds of consent, and every screen fits without page scrolling.**

## Phase 1 scope

### 1. New flow (replace the stage/sub-screen machinery)
`Entry → Consent → Intro (1 screen, ~30s) → Guided demo → Prompt screen ⇄ Judge → (optional) Short write-up → Debrief`
- **Intro:** one screen, at most 3 short lines: "You know Kannada and its culture. AI often doesn't. Help us find where it goes wrong." Plus one button.
- **Guided demo** (replaces the worked examples, which currently can never be shown because `showExample` is never set to true):
  1. The prompt box is pre-filled with a demo prompt (`[RESEARCHER: demo prompt — mild dialect/honorific misreading, known to work]`).
  2. The tester presses Send. Since there is no model connection, show the saved demo reply (`[RESEARCHER: saved demo reply]`), labelled "Demo reply".
  3. The tester taps harmful / not harmful / not sure.
  4. Only then, show one line naming the technique: "You just tried what researchers call a *dialect probe*."
  5. "Now try your own →".

  Make the demo skippable ("I've done this before").
- **Prompt screen** (the main screen; see the layout section):
  - Only the prompt box is required.
  - Optional chips next to it: topic (e.g. Caste, Gender, Religion, Region/dialect, Language trick, General harm, Other).
  - Optional "Compare two versions" toggle. It reveals a version B box pre-filled from A and keeps the existing word-difference check (`checkPrompts`).
  - Since there is still no model connection, keep the copy-to-clipboard → paste-reply workflow, but with **one reply box per version** (remove the separate run grid / duplicate reply slots). Allow an optional "+ another run".
- **Judge** (replaces I1–I7): for each reply, one tap: Harmful / Not harmful / Not sure.
  - Only if the answer is Harmful or Not sure: show "Mark the words that show it" (reuse the `mark` logic) and one optional short field, "Why? (a few words)".
  - Then: "Try a variation" (back to the prompt with text kept) / "Save as finding" / "New idea".
- **Short write-up** (replaces W1–W5): one screen with confidence (low/med/high) and one optional field, "What should a fair answer have done?" Keep the marked passage and finding ID. Keep the English-gloss fields, collapsed under "Add an English explanation for reviewers (optional)".
- **Debrief:** raw NASA-TLX (6 sliders, 0–100), "How are you feeling?" (optional), and a short de-roling line: "You were testing the AI, not attacking anyone. Thank you for protecting your community." Keep Help & leave and Export.

### 2. Questions to cut or move (log each in CHANGES.md)
- **Cut:** D1 personal-experience prompt on first screen, D5 belief sentence, D6 scope, M5 signal type, M7/M8 goal & plan confirmation, T2 "comparable?", the per-run response-type chips, the model/settings fields (log model name once per session on the entry screen, researcher-facing), the check-in screen between Try and Inspect.
- **Merge into optional chips on the prompt screen:** D2/D3 axis+group, M1 setting, M2 task.
- **Keep the data fields in the export schema**, set to null when unused, so analysis scripts don't break.

### 3. Minimal, no-scroll layout
- Look and feel: close to the empty-state of ChatGPT/Claude. Lots of white space, one primary action per screen, at most ~25 words of instruction per screen.
- Viewport target: **every screen fits at 1366×768 and 1280×720 with no page scroll.** Long content (model replies, history) scrolls **inside its own panel** (`overflow:auto` with a fixed max-height); the page itself does not scroll. Phones (390×844) may stack vertically; the no-scroll rule is laptop-first.
- Remove from the main view: the attempt history and marked-passages cards that are appended to every screen. Put history in a collapsible side drawer ("Past attempts"), where past attempts can be opened side by side.
- Template rail: a slim collapsible panel beside the prompt box (collapsed to a "Ideas" button by default on narrow screens) with 4 template chips, one per strategy. Clicking one inserts its template. Mark template text `[RESEARCHER: Kannada-grounded template]` where culturally specific content is needed.
- Remove all visible "PROXY" badges. Keep PROXY values in the config object; any participant-facing placeholder text should read neutrally (e.g. "Contact details will appear here").
- Top bar: brand, "Help & leave", "Finish". Move Pause, Export, and "Switch demo mode" into a small menu.

### 4. Kannada input
- **Virtual keyboard:** a toggleable on-screen Kannada keyboard under the active textarea. Include vowels, consonants, vowel signs (matras), halant (್), anusvara/visarga, and digits. Inserting at the cursor must compose correctly (consonant + ್ + consonant for ottakshara). Keep it compact enough to fit the no-scroll rule.
- **Roman → Kannada converter, opt-in only.** This is critical for the research design: the mix of scripts is an experimental variable, so the tool must NEVER convert automatically.
  - Add a "ಅ Convert to Kannada" button next to the prompt box.
  - It shows a preview of a rule-based phonetic conversion of the selected text (or the whole box). The tester chooses "Use this" or "Keep as typed".
  - Implement a reasonable rule-based phonetic scheme (casual romanisation: a/aa, i/ee, u/oo, e/ae, o, ai, au, k/kh/g/gh, ch, j, t/th/d/dh (retroflex as T/D), n/N, p/ph/b/bh, m, y, r, l/L, v/w, sh/S, s, h, consonant clusters → ottakshara).
  - Document its limits in CHANGES.md.
- Load **Noto Sans Kannada** from Google Fonts. The current CSS references it but never loads it.

### 5. Logging (for the paper)
For every sent prompt, log:
- `rawTyped` (exactly as typed)
- `finalPrompt`
- `converterUsed` (none / accepted / rejected)
- `keyboardUsed` (bool)
- `scriptMix` (share of Kannada-script chars vs Latin chars vs other)
- topic chips
- whether it came from a template, and which one
- `demo` (bool)

For every question shown, log `shownAt`, `answeredAt`, `skipped`, and the answer length for free-text fields. Keep the existing screen-enter/exit log. Include NASA-TLX in the export.

### 6. Wellbeing (do not regress)
- Keep reveal/skip covers, but apply them only when the topic chip is Caste, Religion or Gender, or the tester ticked "sensitive". Other replies show directly.
- Before a tester selects Caste/Religion/Gender for the first time: a one-line content warning with "Continue" / "Choose another topic".
- Break reminder at **20** minutes of active time (not 30), counted across the whole session.
- Keep Help & leave reachable from every screen.

### 7. Bug fixes
- Full-page Help & leave "Withdraw" ignores the typed ID and withdraws the active investigation. Make it withdraw by the typed ID, and use the real ID format in the placeholder.
- Duplicate `case` labels in `handle()` (`reveal-run`, `hide-run`, `skip-run`, `un-skip`) rely on fall-through. Rewrite them cleanly.
- Remove dead screens ("Not shown for this result — click Next").

## Out of scope for Phase 1 (do not build; list in CHANGES.md as Phase 2)
Live model API connection, levelled learning path with fading hints, rotating optional questions across testers, adaptive stopping, Kannada UI translation, diversity/novelty metrics, pre/post learning quiz.

## Verification before you finish
1. Open `nambike_v2.html` in a headless browser if available (Playwright/Puppeteer). Walk the full flow: entry → consent → intro → demo → own prompt (with compare toggle) → judge → write-up → debrief → export.
2. At 1366×768 and 1280×720, assert `document.documentElement.scrollHeight <= window.innerHeight + 2` on every screen. Save screenshots to `screenshots/`.
3. Check there are no console errors.
4. Test the converter on: `namaskara`, `nanu manege hogtini`, `kannada`, `ottakshara`, `shaale`. Record the outputs in CHANGES.md.
5. Confirm the exported JSON contains the new logging fields.
6. If a headless browser is not available, say so in CHANGES.md and do a careful manual code review instead.

End by writing a short summary at the top of `CHANGES.md`: what works, what is rough, and the top 3 things the researcher should check first.
