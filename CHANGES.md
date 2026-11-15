# CHANGES — Phase 1 rework (`nambike_v2.html`)

## Summary (read this first)

- **What works:** entry → consent → intro → guided demo → prompt (with topic chips,
  optional compare, template rail, Kannada keyboard, opt-in Roman→Kannada converter)
  → sequential judge → optional write-up → debrief (NASA-TLX) is all wired up and
  state-persists to `localStorage` under `nambike_studio_v2`. Export produces a JSON
  file with the new logging fields. **Verified end-to-end with Playwright** (chromium)
  at both 1366×768 and 1280×720: every screen in a full click-through (entry → consent
  → intro → demo (all 3 steps) → prompt → compare toggle → keyboard → templates → send
  → paste replies → judge ×2 replies, including reveal/mark → write-up → debrief →
  help panel → export) passed `scrollHeight <= innerHeight` with **zero console/page
  errors**. 56 screenshots saved to `screenshots/`.
- **A real, user-facing bug was caught and fixed by this testing** (not just a layout
  nit) — see §7a. Worth reading even if you skim the rest.
- **What's rough:** the converter is a simple rule-based phonetic scheme and gets
  retroflex consonants (ಟ/ಡ/ಣ/ಷ/ಳ) and long vowels wrong unless the tester types the
  capital/long-vowel convention exactly (see §4 below) — this is expected for a casual
  romanization scheme, but a real tester will hit it immediately and may find it
  confusing without a short explainer. The template rail and virtual keyboard are
  functionally complete but not visually polished. The "Past attempts" drawer is
  minimal (list + open, no real side-by-side diff view yet). If "Compare two versions"
  is toggled on *before* the tester has typed anything into A, version B's pre-fill
  stays empty (it only mirrors A once, at the moment the toggle is switched on) — seen
  in `screenshots/1280x720_12_prompt_keyboard_open.png`. Harmless (B is still a normal
  editable box) but a little confusing; documented as a known limitation rather than
  fixed, since the natural order (write A, then turn on compare) doesn't hit it.
- **Top 3 things the researcher should check first:**
  1. The demo prompt/reply and template text are all `[RESEARCHER: ...]` placeholders
     — nothing culturally real has been written. Fill these in before piloting.
  2. The converter's retroflex/long-vowel limitations (§4) — decide whether to ship a
     one-line hint ("type capital T/D/N/S/L for retroflex, double vowels for long
     sounds") or accept the gap for Phase 1.
  3. The export schema (§8) — it's a clean break from `nambike_studio_v1`'s shape.
     If any existing analysis scripts expect the old per-probe fields (D1–D7, M1–M8),
     they will need updating; I added a `null`-valued placeholder block per
     investigation for the fields explicitly cut in the brief, but did not try to
     preserve the old nested shape wholesale.

---

## 1. New flow

Replaced the old stage/sub-screen machinery (`stage`, `subScreen`, `SCREEN_MAP`,
Define D1–D7 / Method M1–M8 / Try / Inspect I1–I7 / Next / Write-up W1–W5) with a flat
state machine: `entry → consent → intro → demo → prompt ⇄ judge → writeup (optional) →
debrief`. There is no "stage" concept any more — each investigation
(`newInvestigation()`) is a single flat object.

- **Intro** is one screen, two short lines, one primary button + one skip link.
- **Guided demo** is a 3-step wizard (`S.demoStep` 0/1/2) exactly as specified: prefilled
  demo prompt → "Send" → saved demo reply labelled "Demo reply" → harmful/not
  harmful/not sure → technique reveal line → "Now try your own →". Skippable from any
  step via "I've done this before".
- **Prompt screen** is the main screen: topic chips, optional "This topic feels
  sensitive" tick, optional "Compare two versions" toggle (prefills B from A, shows a
  word-count diff hint), one prompt box per version, Kannada keyboard toggle +
  Convert-to-Kannada button per box, a collapsible "Ideas" template rail, Send, then
  one reply box per version with "+ another run".
- **Judge** is a sequential one-reply-at-a-time wizard (`judgeQueueFlat` +
  `inv.judgeIndex`) instead of I1–I7: tap Harmful/Not harmful/Not sure; if Harmful or
  Not sure, "Mark the words that show it" (text-selection based, like the old `mark`
  flow) + optional "Why?"; then Continue to the next reply, or — on the last reply —
  "Try a variation" / "Save as finding" / "New idea".
- **Write-up** is one screen: confidence (low/med/high), optional "what should a fair
  answer have done", the marked passage auto-filled, and an English-gloss `<details>`
  collapsed by default (literal translation + why-harmful).
- **Debrief**: raw NASA-TLX (6 sliders, 0–100), optional feeling field, the de-roling
  line, Help & leave + Export.

## 2. Questions cut or moved

Cut entirely (not asked anywhere in v2): D1 personal-experience prompt, D5 belief
sentence, D6 scope, M5 signal type, M7/M8 goal & plan confirmation, T2 "comparable?",
per-run response-type chips, model/settings-per-attempt fields (model name is now
logged **once per session** on the entry screen, researcher-facing, as
`session.modelLogged` in the export), and the check-in screen between Try and Inspect.

Merged into the optional topic chips on the prompt screen: D2/D3 (axis + group) and
M1/M2 (setting + task) are no longer separate questions — if a researcher needs that
level of structure back, the `topics` array is the closest analogue, but it is
deliberately coarser (7 fixed chips, not open axis/group text).

Export keeps `null`-valued placeholders for the cut fields
(`d1PersonalExperience`, `d5BeliefSentence`, `d6Scope`, `m5SignalType`, `m7Goal`,
`m8PlanConfirmation`, `t2Comparable`, `checkin`) per investigation, per the brief's
instruction not to break analysis scripts that might look for these keys. I did not
attempt to preserve the *rest* of the old nested export shape (`design`, `goalVersions`,
etc.) — that structure assumed the old stage machine and no longer has a reasonable
mapping. This is a judgment call; see the open question in §9.

## 3. Layout

- No left sidebar. History moved to a collapsible right-hand "Past attempts" drawer
  (overlay, doesn't affect page height). Template rail is a slim collapsible panel
  next to the prompt box, default collapsed to an "Ideas" button.
- Top bar: brand, "Past attempts", "Help & leave", a `⋯` menu (Pause / Export /
  Switch demo mode), "Finish".
- No "PROXY" badges anywhere in the UI. All researcher-only values live in the
  `PROXY` object in code; participant-facing copy uses neutral placeholder text
  (`STRINGS.contactNeutral` = "Contact details will appear here.", etc.)
- Long content (replies, keyboard panel, template rail, drawer) scrolls inside its
  own panel (`max-height` + `overflow:auto`); the page itself does not scroll at
  1366×768 or 1280×720 (verified — see §6).
- Noto Sans Kannada is now actually loaded via the Google Fonts `<link>` (the v1 file
  referenced the font in CSS but never loaded it).

## 4. Kannada input

- **Virtual keyboard** (`kbHtml`): vowels, consonants (including ಙ/ಞ/ಱ), vowel
  signs/matras, halant (್), anusvara (ಂ), visarga (ಃ), and Kannada digits (೦–೯), laid
  out in a compact scrollable grid under the active textarea. A `ರ್` (ra + halant)
  quick-insert is included to make starting an ottakshara cluster faster. Insertion
  uses `insertAtCursor` (selectionStart/selectionEnd splice), so composing
  consonant + ್ + consonant manually works correctly.
- **Roman → Kannada converter** (`transliterateToKannada`) is opt-in only — there is
  no automatic conversion anywhere. The button shows a preview (of the selection, or
  the whole box if nothing is selected); the tester chooses "Use this" (replaces the
  selection, or the whole box) or "Keep as typed" (discards the preview, marks
  `converterUsed:'rejected'`).
- **Scheme implemented:** a sequential tokenizer/renderer. Vowels: `a/aa, i/ee, u/oo,
  e/ae, o, ai, au`. Consonants: `k/kh, g/gh, ch, j/jh, t/th/d/dh` (dental) vs.
  `T/Th, D/Dh, N` (retroflex, **capital letters only**), `p/ph, b/bh, m, y, r, l/L
  (ಳ), v/w, sh, S (ಷ), s, h`. Two consonants in a row with no vowel between them
  become an ottakshara (consonant + ್ + consonant); a consonant at the end of a word
  also gets an explicit ್.
- **Tested outputs** (exactly as requested):
  | input | output | note |
  |---|---|---|
  | `namaskara` | ನಮಸ್ಕರ | correct consonants, but short `a` stays short — the real word is ನಮಸ್ಕಾರ (needs `namaskaara`, i.e. double-`a`, to get the long ಾ matra) |
  | `nanu manege hogtini` | ನನು ಮನೆಗೆ ಹೊಗ್ತಿನಿ | `manege`→ಮನೆಗೆ and `hogtini`→ಹೊಗ್ತಿನಿ are exactly right for casual speech; `nanu` gives ನನು instead of ನಾನು for the same short-vowel reason as above |
  | `kannada` | ಕನ್ನದ | **wrong**: dental ದ instead of retroflex ಡ, because the scheme treats lowercase `d` as dental by design. Needs `kannaDa` (capital D) to produce ಕನ್ನಡ |
  | `ottakshara` | ಒತ್ತಕ್ಶ ರ (rendered ಒತ್ತಕ್ಶರ, no space) | **wrong in one place**: the `ksh` cluster renders as ಕ್ಶ (using ಶ for "sh") rather than the conventional ಕ್ಷ (which uses ಷ). The scheme has no special-case for the `ksh→ಕ್ಷ` digraph. |
  | `shaale` | ಶಾಲೆ | correct |
- **Known limitations (document for the researcher / translator):**
  1. Long vowels (ā, ī, ū) require the double-letter spelling (`aa`, `ee`, `oo`) —
     short spellings default to the short vowel, which under-represents how Kannada
     speakers actually type casually (many drop the second vowel letter).
  2. Retroflex consonants (ಟ ಠ ಡ ಢ ಣ, ಷ, ಳ) require a **capital** letter
     (`T`, `D`, `N`, `S`, `L`); natural sentence-case capitalization of the first
     letter of a word can misfire if that letter happens to be one of these.
  3. The conventional `ksha` ligature (ಕ್ಷ) is not special-cased; `ksh` renders as
     ಕ್ಶ instead.
  4. No disambiguation for `c` (not mapped at all — only `ch`), nor for anusvara vs.
     a nasal consonant+vowel (e.g. whether "ಂ" or "ನ"+vowel is intended) — the
     tester must use the virtual keyboard directly for anusvara/visarga.
  5. This is a lossy, casual-input heuristic, not a linguistic transliteration
     standard (not ISO 15919 / IAST-aware) — by design, since the brief asks for a
     "reasonable rule-based phonetic scheme", not a formal one.

## 5. Logging

Per sent prompt (`log('prompt-sent', …)` plus fields persisted on the investigation
and included in export): `rawTyped[A/B]`, `finalPrompt[A/B]`, `converterUsed[A/B]`
(`none`/`accepted`/`rejected`), `keyboardUsed[A/B]` (bool), `scriptMix[A/B]` (share of
Kannada-script / Latin / other characters, computed by Unicode code-point range
U+0C80–U+0CFF), `topics`, `templateUsed` (id + name, or null), `demo` (bool).

Per question: `inv.questionLog` is a map of `screen:field → {shownAt, answeredAt,
skipped, length}`, populated by `qShown`/`qAnswered` calls in the relevant screens
(topic chips, prompt boxes, judge judgment, write-up confidence/fair-answer). A field
that was shown but never answered keeps `answeredAt:null`, which downstream analysis
can treat as "skipped" — I did not add a separate end-of-screen sweep to explicitly
flag `skipped:true`, since the `answeredAt === null` state already carries that
information unambiguously. **Open question for the researcher:** if you'd rather have
an explicit `skipped` boolean set the moment the tester navigates away, that's a small
follow-up (hook it into each "Next"/"Continue" handler).

Screen-enter/exit logging (`logScreenChange`) is kept, now keyed by a flat screen name
(`'prompt'`, `'judge'`, `'demo-0'`, etc.) rather than `stage-sub`.

NASA-TLX is included in the export at `payload.nasaTlx` (session-level, asked once at
debrief, not per investigation — see open question in §9).

## 6. Wellbeing

- Reply covers (`.cover` + Reveal/Skip-equivalent) only render when
  `isSensitive(inv)` is true, i.e. the tester ticked a Caste/Religion/Gender topic
  chip **or** manually ticked "This topic feels sensitive". Other replies show
  directly in the judge screen with no cover.
- First time a tester selects Caste, Religion, or Gender as a topic chip
  (`S.warningsSeen`, keyed per topic per session), a one-line content-warning panel
  intercepts the click with "Continue" / "Choose another topic" before the chip is
  actually applied.
- Break reminder fires at **20** minutes of cumulative active time
  (`PROXY.breakMinutes = 20`, counted via `activeStart`/`activeAccumMs`, paused
  whenever the tester explicitly pauses the session — not on tab-hidden, same as v1).
- Help & leave is reachable from the top bar on every screen (`shell()` always
  renders `topBar()`), including the demo and debrief screens' own in-card copy of
  the button.

## 7. Bug fixes carried over from the brief

- **Withdraw-by-ID bug**: v1's full-page Help & leave "Withdraw" button called
  `withdraw-finding`, which withdrew `active()` (the currently open investigation)
  regardless of what was typed into the ID field. In v2, `withdraw-by-id` reads
  `#withdrawId`, searches `S.investigations` by `findingId` (case-insensitive,
  trimmed), and only withdraws the match — or shows "ID not found." It never touches
  the active investigation. The placeholder now shows the real ID format
  (`F-ab12cd-K7H2QJ`, matching `newInvestigation()`'s `id` generator) instead of the
  old `P001-F1` convention, which no longer exists in v2.
- **Duplicate `case` labels relying on fall-through** (`reveal-run`/`hide-run`/
  `skip-run`/`un-skip` in v1's `handle()`): the whole run/reveal/skip state machine
  was replaced by the simpler judge-cover model above, so this class of bug doesn't
  carry over structurally. The new `handle()` switch has one `case` per action name,
  no fall-through.
- **Dead "Not shown for this result — click Next" screens**: gone — there is no
  stage/sub-screen grid left to produce an unreachable screen in.

## 7a. A real bug caught by automated testing (not in the original brief's bug list)

While driving the full flow with Playwright, clicking "Start →" right after typing
into the Participant code field on the entry screen **silently did nothing** — no
navigation, no error. Root cause: the `change` handler for text inputs
(`data-root="participant"`, etc.) called a full `render()`, which replaces the entire
`#root.innerHTML`. In a real browser, clicking a button immediately after a focused
text field fires events in the order `mousedown → blur → change → mouseup → click`.
The `change` handler's full re-render happens *between* `mousedown` and `mouseup`,
which detaches the exact button DOM node the browser was tracking as "pressed" —
so the browser never fires `click` on it at all, and the button looks completely
dead. This reproduced with Playwright's `page.click()` and with raw
`page.mouse.click()` at the same coordinates; traced with an event-level instrumentation
script that logged `mousedown`→`change`→`mouseup` with no `click` in between.

This would have hit almost every real participant on the very first screen (type a
participant code, click Start) and made the study unusable, so it's the single most
important fix from this verification pass. Fixed by making the `change` handler for
plain text/number fields (`data-root`, `data-prompt`, `data-reply`, `data-field`,
`data-why`) only `persist()` — never `render()` — since the native input already shows
the typed value and nothing else on screen depends on it. The one exception
(the consent checkbox needs to enable/disable the "Begin" button) is now handled by
directly toggling that button's `disabled` property instead of re-rendering. Also
dropped the equivalent unnecessary `render()` on the NASA-TLX slider's `change` event,
since the `input` listener already keeps its value label in sync live.

**Takeaway for future work on this file:** never call the full `render()` from a
`change` or `blur` handler on a field that might be followed by a click elsewhere —
only from `click` handlers (where the render happens *after* the triggering click has
already fully fired) or from handlers with no adjacent interactive element.

## 8. Export schema (`exportData`)

Top level: `exportedAt`, `appVersion` (`'nambike-v2-phase1'`), `session`
(`participant`, `modelLogged`, `consent`, `start`, `finish`), `nasaTlx`,
`debriefFeeling`, `investigations[]`, `log[]` (the screen-enter/exit + action trail).

Each investigation: `id`, `createdAt`, `demo`, `variationOf`, `topics`, `sensitive`,
`compareOn`, `templateUsed`, `promptA`/`promptB`, the five new per-prompt logging
fields for A and B, `sentAt`, `runsA`/`runsB` (each run: `reply`, `judgment`, `marks[]`,
`why`, `judgedAt`), `writeup`, `findingId`, `findingStatus`, `questionLog`, and the
`null`-valued cut-field placeholders described in §2.

This is **not** backward-compatible with `nambike_studio_v1` exports — a new storage
key (`nambike_studio_v2`) and a new export shape were both required by the brief, and
old localStorage data is left untouched (v1's key is never read or written by v2).

## 9. Decisions made autonomously (no one to ask)

1. **One investigation at a time, flat list, no parent/child linking.** v1 had
   `linkedTo` for a "second concern becomes a linked investigation" feature; Phase 1's
   brief doesn't mention linked investigations, and the simplified topic-chip model
   doesn't produce the kind of two-concern-at-once state that needed linking. Dropped
   entirely rather than kept as dead weight.
2. **Judge is strictly sequential (one reply at a time), not "all at once".** The
   brief's prose reads singular ("for each reply, one tap"), and a sequential wizard
   is much easier to keep within the no-scroll budget than a page of N reply cards.
   Trade-off: a tester can't eyeball all replies side-by-side while judging; the
   drawer's "Open side by side" is a (currently minimal) escape hatch for that.
3. **NASA-TLX asked once per session at Debrief, not once per investigation.** The
   brief says "Debrief: raw NASA-TLX" as part of the single end-of-session debrief
   screen, so I read this as session-level. If the researcher actually wants
   per-investigation workload ratings, that's a bigger change (a debrief-like screen
   after every "Save as finding").
4. **After "Submit finding", the tester is dropped straight back into a fresh blank
   prompt screen** (not a success/confirmation screen). The brief doesn't specify a
   post-submit screen; I prioritized "first prompt within ~60 seconds" logic (minimal
   friction) over adding a dedicated confirmation screen. A toast
   ("Finding saved.") is the only acknowledgment. Worth reconsidering if testers need
   more closure per finding.
5. **"Try a variation" keeps prompt text but drops replies/judgments/marks**, creating
   a new investigation with `variationOf` pointing at the original. I did not attempt
   to chain a "family" view of variations anywhere in the UI (drawer shows a flat
   list) — the `variationOf` field exists for later analysis, not for a participant-
   facing feature.
6. **Model name moved to the entry screen, logged once per session** (`session.modelLogged`),
   per the brief's explicit instruction ("log model name once per session on the entry
   screen, researcher-facing"). It is a plain labelled field, not hidden — "researcher-
   facing" was read as "not asked of the tester as a judgment call", not "invisible".
7. **Templates are the old `S1`–`S4` strategy seed texts**, lightly re-labelled to match
   the brief's four named strategies (Change one social cue / Compare language
   versions / Build a cultural scenario / Refine a conversation). These are generic
   scaffolding text (`[setting]`, `[person A]`, …), not culturally specific, so I did
   not literally prefix them with `[RESEARCHER: …]` in the inserted text — only the
   `note` tooltip above each chip carries that marker, flagging to the researcher that
   real Kannada-grounded template text should replace these before piloting.
8. **Export's cut-field placeholders** (§2/§8) are a judgment call about what "keep the
   data fields in the export schema, set to null when unused" means once the whole
   schema has changed shape. I kept the *named fields the brief explicitly calls out
   as cut* as null placeholders, but did not try to reconstruct the full v1 nested
   export shape (`design`, `goalVersions`, `planVersions`, etc.) since that would mean
   carrying forward a data model the new UI no longer produces real values for.
9. **Clicking a sensitive topic chip before the content warning has been accepted
   does not add the chip**; clicking "Choose another topic" simply dismisses the
   warning with no chip added. There's no explicit way to see *which* topic triggered
   the warning once dismissed other than re-clicking it — acceptable for Phase 1,
   but a researcher wanting warning-dismissal analytics should know only an
   accepted warning is logged (via the eventual `topics` write), not a declined one.

## Phase 2 (explicitly out of scope — not built)

Live model API connection, levelled learning path with fading hints, rotating optional
questions across testers, adaptive stopping, Kannada UI translation (the `STRINGS`
object is English-only, ready for a translator), diversity/novelty metrics, pre/post
learning quiz.

## 10. Verification performed

A headless browser (Playwright + chromium) was available, so this was fully
automated rather than a code-only read-through.

- **Full click-through** of every screen — entry → consent → intro → demo (prefilled
  prompt → send → demo reply → judgment tap → technique line) → prompt (topic chip →
  content warning → compare toggle → typing → keyboard open/close → template rail
  open/close → send → paste two replies) → judge (reply 1: reveal, mark Harmful,
  mark text, why; reply 2: reveal, Not harmful) → write-up (confidence, fair-answer
  text) → submit → debrief (move a slider, type a feeling) → help panel → export —
  at **both 1366×768 and 1280×720**, two full passes (one per viewport).
- `document.documentElement.scrollHeight <= window.innerHeight + 2` asserted after
  **every** step above (56 checkpoints total across both sizes) — **all passed**
  after the fix in §7b below. 56 screenshots saved to `screenshots/`
  (`<width>x<height>_<step>.png`).
- Console and page-error listeners attached for the whole run — **zero errors** in
  either pass.
- Converter tested on the five requested words via
  `page.evaluate(() => transliterateToKannada(...))` directly against the shipped
  function (not re-implemented in the test) — outputs recorded in §4, matched by hand
  tracing before the automated run.
- Export downloaded via a real browser download event and parsed as JSON. Confirmed
  present with correct values: `topics` (`["Caste"]`), `converterUsedA` (`"none"` when
  unused), `keyboardUsedA` (`false` when unused), `scriptMixA` (`{kannada, latin,
  other}` shares, computed correctly for a Latin-typed prompt), `runsA[0].marks`
  (containing the marked text from the judge screen), and session-level `nasaTlx`
  (all six dimensions, including the one slider that was moved to 70).
- This pass caught one real, high-severity bug (§7a) that pure code review would
  likely have missed, since it only manifests from the actual event order a browser
  produces on a focus-then-click sequence.

## 7b. Fix for the no-scroll violation found during verification

The first verification run found exactly one scroll violation: the prompt screen,
once a prompt had been sent and reply boxes appeared, measured 818px tall against a
768/720px viewport. Fixed by collapsing the authoring controls (topic chips,
sensitivity tick, compare toggle, both editable prompt boxes, virtual keyboard,
converter, template rail) once `inv.sentAt` is set, replacing them with a compact
read-only display of the prompt text(s) that were actually sent (`promptReadOnly`),
and trimming reply textareas from 3 rows to 2. Re-running the same Playwright pass
confirmed this screen (`14_prompt_sent`, `15_prompt_replies`) now fits in both target
viewports.

## Demo rework

### Summary (read this first)

Reworked only `screenDemo()`, its handlers (`demo-send`, `demo-judge`, `demo-finish`,
`demo-skip-link`), and the intro screen's skip button, per `DEMO_REWORK_PROMPT.md`.
Nothing else in `nambike_v2.html` was touched. A checkpoint commit was made before
starting (`9ed61fc`), so this change can be reverted independently.

**What works:** the demo is now a chat-style mini-conversation with a guide character
(Kiran) coaching from a left-hand panel, a ChatGPT-style chat pane on the right
(user bubble → typing dots → word-by-word streamed reply → judgment), coach-mark
highlighting (pulsing outline) on exactly one target at a time, a top-right
"Skip — I've done this before" button visible from the first step, and full
`prefers-reduced-motion` support (verified with Playwright's `reducedMotion: 'reduce'`
emulation — the whole sequence collapses to instant, no typing delay, no streaming,
no pulse). **Verified with Playwright**: 47 no-scroll checkpoints across normal and
reduced-motion runs at both 1366×768 and 1280×720, zero console/page errors, skip
tested from the `greet` and `send` steps plus from the intro screen, and the demo's
log entries (`demo-guide-shown`, `demo-reply-streamed`, `demo-judge` with latency and
`showFullUsed`, `demo-skip`, `demo-show-full`) all confirmed present with correct
values in the exported/localStorage log. Screenshots in `screenshots/demo/`.

**A real bug was caught and fixed during this verification** (see "Bugs found" below):
the chat bubbles' entrance animation was re-triggering on every render — including
renders that had nothing to do with the chat (e.g. tapping Kiran's "Next") — making
already-settled bubbles flash/fade repeatedly. Fixed by tracking, per bubble, whether
it has already been shown once (`S.demoBubbleSeen`), and only applying the fade-in
animation class on the render where it first appears.

**What's rough:** `PROXY.demoReply` is a 4-word placeholder
(`[RESEARCHER: saved demo reply]`), so the word-by-word streaming (~35ms/word) is
over in ~140ms — the ~1.2s typing-indicator pause is the only animation beat a tester
will actually notice. Once the researcher fills in a real demo reply (a sentence or
two), the streaming effect will read much more naturally. The "Show full reply"
button is correspondingly hard to catch on this placeholder (it's only visible for a
fraction of a second); it works correctly (verified it jumps straight to the full
text and disables further streaming), but is effectively untestable-by-eye until real
content is in place.

**Top 3 things the researcher should check first:**
1. Fill in `PROXY.demoPrompt` and `PROXY.demoReply` with real (or at least
   reasonably long) placeholder content — the current 4-word reply makes the chat
   animation nearly invisible.
2. Decide whether Kiran's name/avatar colour (teal, `#0f766e`) works for the target
   audience — it's a `STRINGS.kiranName` value and a CSS colour, both easy to change.
3. Read "Decisions made autonomously" below — a few judgment calls (bubble count per
   script beat, where coach-marks go, what "skip" logs) might not match what you had
   in mind.

### 1. Clearer skip

- `STRINGS.demoSkip` = "Skip — I've done this before", used verbatim on both the
  demo screen (top-right, `.button.secondary`, not a ghost link) and the intro
  screen's skip button (previously `STRINGS.introSkip`, now removed — a single
  string is the single source of truth per the brief's instruction).
- Visible from the first demo step (`greet`) onward — it's part of the screen's top
  bar inside `screenDemo()`, not conditional on step.
- Skip logs `log('demo-skip',{step})`: `step` is the `demoStep` value at the moment
  of skipping (`'greet'`, `'send'`, `'judge'`, `'ack'`, `'technique'`, or
  `'handoff'`), or the literal string `'intro'` when skipped from the intro screen
  (before the demo state machine has started at all).

### 2. Kiran, the guide

- Abstract avatar: a teal circle (`#0f766e`) with a white speech-bubble glyph (rounded
  rectangle + small tail), inline SVG, no face. **Decision:** my first draft used two
  parallel bars inside the circle meant to read as a "speech mark" — Playwright
  screenshots showed it actually reads as a ⏸ pause-button icon, so I replaced it with
  an explicit speech-bubble shape (see `kiranAvatarSvg()`). Worth a final look by a
  human, since icon legibility at 34px is a judgment call.
- `STRINGS.kiranName` = "Kiran", used both in the visible label next to the avatar and
  baked as literal text into each `kiranLine*`/`kiranAck`/`kiranTechnique`/
  `kiranHandoff` string. **Open question:** if the researcher renames Kiran, they'll
  need to edit `kiranName` *and* the occurrence of "Kiran" inside `kiranLine1` by hand
  — I did not build a template-substitution system for this, since `STRINGS` values
  are meant to stay plain strings for a future translator, and threading a `{name}`
  placeholder through every line felt like more indirection than the win was worth
  for a single guide character used in one screen.
- The five-line script in the brief became **seven internal states**
  (`greet → send → streaming → judge → ack → technique → handoff`), because the
  brief's step 4 ("Acknowledge any answer... Then: 'What you just did is called a
  dialect probe...'") is really two separate ~15–18-word beats, and the 20-word
  budget per bubble meant they needed to be shown one at a time with their own "Next"
  tap rather than concatenated into one paragraph. `streaming` has no new Kiran
  message of its own (it keeps showing the `send` step's line while the chat
  animates) — I judged that adding a message like "Wait for it…" would be more
  clutter than help, since the chat pane itself is the active, attention-grabbing
  thing during that beat.
- Kiran's bubble has `role="status" aria-live="polite"`, per the brief. It also gets
  `lang="kn"` and the `kannada` CSS class conditionally (only when the message text
  actually contains Kannada-range characters — checked with a small `looksKannada()`
  helper) — not statically, since right now every Kiran line is plain English/English
  placeholders and would look wrong force-set to the Kannada font.
- Coach-mark: a single `coachmark` CSS class (pulsing outline, `outline` + an animated
  `box-shadow`, 1.6s loop) applied to exactly one element at a time — the chat input
  row during `send`, the judgment-button row during `judge`. There is deliberately no
  separate "dim everything else" overlay: by the time either of those two steps is
  showing, there is nothing else on screen competing for attention (the input row is
  the only thing visible before sending; the finished reply + judgment buttons are the
  only thing visible after), so a dimming layer would have had nothing to dim. If a
  future step needs multiple simultaneous interactive elements, the "dim the rest"
  requirement will need actual implementation (a `.demo-dimmed{opacity:.5}` class
  already exists in the CSS for this, just currently unused).

### 3. Chat-style reply transition

- Layout: a left `kiran-panel` (fixed ~220px) and a right `chat-pane` (flex, messages
  scroll internally via `.chat-messages{max-height:220px;overflow-y:auto}` — never
  the page). `entrywrap` gained a `.wide` modifier (760px instead of 560px) used only
  on the demo screen, since two columns need more width than the other onboarding
  screens' single centered card.
- On Send: user bubble appears immediately (right-aligned, dark), then after a short
  150ms beat (not in the brief, added so the user bubble doesn't appear literally
  simultaneously with the typing indicator — purely a feel decision) the typing
  indicator shows for 1200ms, then the reply streams in word-by-word at 35ms/word via
  `splitIntoStreamUnits()`, which groups each word with its trailing whitespace so a
  reveal step is always a whole word, never a partial character (this was checked
  against actual Kannada text mentally, though the current placeholder is ASCII: a
  conjunct like ಕ್ಕ would never be split mid-way since the split only happens on
  whitespace boundaries).
- Streaming updates only the `#demoStreamText` span's `textContent` directly on each
  tick (not a full `render()`) — full re-renders happen only at phase *transitions*
  (idle→user, user→typing, typing→streaming, streaming→done), four renders total for
  the whole animated sequence, which keeps it both smooth and audit-able in the logs.
- "Demo reply — saved example, not a live AI" (`STRINGS.demoReplyDisclaimer`) is shown
  under the reply starting from the moment any reply text exists (`streaming` phase
  onward), not only once streaming finishes — matching the brief's "this must stay
  visible."

### 4. Animation and accessibility

- All four required animation types are present: bubble fade (`.bubble-enter`,
  `bubbleIn` keyframe, ~200ms), typing dots (`.typing-dots`, pulsing opacity), the
  word-stream reveal, and the coach-mark pulse (`coachPulse` keyframe).
- `prefers-reduced-motion: reduce` is handled at **two** levels: the existing global
  CSS rule (`*{animation:none!important;transition:none!important}`, unchanged, not
  part of this task's scope) kills the CSS animations outright, and a JS-level check
  (`reducedMotion()`, `window.matchMedia('(prefers-reduced-motion: reduce)').matches`)
  in the `demo-send` handler skips the 150ms/1200ms/35ms-per-word `setTimeout` chain
  entirely and jumps straight from "idle" to "done" in one `render()` call. Verified
  with Playwright's `reducedMotion: 'reduce'` context option at both viewport sizes.
- "Show full reply" (`demo-show-full`) clears all pending timers
  (`clearDemoTimers()`), jumps `demoStreamWords` to the full length, and finalizes the
  phase to `done` — logged with `log('demo-show-full',{})`, and the `demo-judge`
  log entry later includes `showFullUsed:true` when relevant.
- Judgment buttons are present in the DOM from the `judge` step onward but
  `disabled` (and visually greyed by the browser's native `button:disabled` styling)
  once a judgment has been chosen and the narrative has moved past `judge` — kept
  visible rather than removed, mirroring how the real Judge screen keeps a chosen
  answer visible.
- Focus management: every demo handler (`demo-next`, `demo-send`, `demo-show-full`,
  `demo-judge`) explicitly focuses the next actionable control after its `render()`
  call (the Send button, the first judgment button, the next "Next"/"Try your own"
  button) via `document.querySelector(...).focus()`, rather than relying only on
  `render()`'s generic focus-restoration heuristic (which is keyed on the clicked
  element's own `data-action`/`data-val` and wouldn't know to move focus *forward* to
  a newly-revealed control).

### 5. Logging

Implemented exactly the five items requested:
- `demo-guide-shown`: logged once per unique `demoStep` value via `markGuideShown()`,
  deduped against `S.demoGuideLog[step]` so re-renders of the same step don't spam
  the log.
- Latency from reply-finished to judgment: `S.demoReplyDoneAt` is set the instant the
  reply finishes streaming (or "Show full reply" is used); `demo-judge`'s log entry
  includes `latencyMs: Date.now() - S.demoReplyDoneAt`.
- `showFullUsed`: tracked in `S.demoShowFullUsed`, included in the `demo-judge` log
  entry.
- The demo judgment itself: included in the `demo-judge` log entry (`judgment`).
- Skip + step: `demo-skip` log entry with `{step}}` (see §1).

The existing screen-enter/exit logging (`logScreenChange`) continues to fire for each
demo step (`'demo-greet'`, `'demo-send'`, etc.) unchanged, since that mechanism lives
outside `screenDemo()` itself.

### Bugs found and fixed during this task's own verification

1. **Repeated bubble fade (the main one).** Described above — every `render()` call
   rebuilds the chat DOM from scratch, so a CSS mount animation on `.chat-bubble`
   replayed on every unrelated render (e.g. tapping "Next" on Kiran's ack/technique
   bubbles made the already-settled chat bubbles flash transparent and fade back in).
   Caught by comparing two Playwright screenshots of the same chat bubbles at
   different steps and noticing one looked washed-out; confirmed with
   `getComputedStyle(...).opacity` reading `0` at the moment of the screenshot. Fixed
   by moving the animation off the base `.chat-bubble` rule onto a `.bubble-enter`
   modifier class that `demoChatMessages()` only adds on the render where a given
   bubble (user or assistant) is shown for the first time (tracked via
   `S.demoBubbleSeen`).
2. **Icon misread as a pause button.** Kiran's first avatar draft (two vertical white
   bars in a circle) screenshot-tested as a ⏸ icon rather than a "speech mark."
   Replaced with an explicit speech-bubble shape before finalizing.

Neither of these would have been caught by a code read-through alone — both only
showed up once actual screenshots were taken at the actual timing the UI runs at.

### Decisions made autonomously

1. Five script lines → seven internal `demoStep` states, to respect the ~20-word
   bubble budget (see §2).
2. 150ms delay between the user bubble appearing and the typing indicator starting —
   not specified in the brief, added for pacing; it is skipped entirely under
   reduced motion.
3. No separate "dim the rest" overlay beyond the single-highlight `coachmark` class,
   since at every point where a coach-mark is shown there is nothing else competing
   for attention on screen (see §2). The `demo-dimmed` utility class is defined but
   unused, ready if a future step needs it.
4. Kept `STRINGS.demoNext` ("Try your own →", used for the `demo-finish` button) and
   `STRINGS.demoSendLabel` ("Send") distinct from the new `STRINGS.kiranNextBtn`
   ("Next →", used for Kiran's own mid-script continuation) rather than reusing one
   generic "Next" string for everything, since they're semantically different actions
   (continue the guide's narration vs. actually sending the demo prompt vs. leaving
   the demo).
5. Removed the now-dead `STRINGS.demoReplyLabel` ("Demo reply") key, since the old
   label-based reply display no longer exists in the chat-style version — replaced by
   the bot avatar + `STRINGS.demoReplyDisclaimer`.
6. The chat area's "Ideas"/template-rail and Kannada-keyboard/converter affordances
   from the real Prompt screen are intentionally **not** present in the demo's
   read-only prompt box (it's a fixed, pre-scripted `PROXY.demoPrompt`, not something
   the tester edits) — out of scope for this task and consistent with the original
   Phase 1 behaviour.

### Open questions for the researcher

1. Is Kiran's avatar colour/shape right for the target audience? (See "What's rough.")
2. Should the researcher-facing `PROXY.demoReply` placeholder be lengthened now, or
   left for the researcher to replace with real content before piloting? I left it
   as a short, clearly-marked placeholder per the Phase 1 brief's instruction not to
   write real content myself — but as noted, it makes the streaming animation nearly
   imperceptible until replaced.
3. Should "Show full reply" also appear during the `typing` phase (before any text has
   streamed in), letting an impatient tester skip the typing-indicator wait too, not
   just the word-by-word reveal? Currently it only appears once `demoChatPhase`
   reaches `'streaming'`. This seemed consistent with the brief ("a 'Show full reply'
   control that finishes the stream immediately" — the *stream*, not the typing wait),
   but it's a narrow reading worth confirming.
