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
