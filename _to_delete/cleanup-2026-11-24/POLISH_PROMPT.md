# Nambike: coherence pass (options, one layout system, Kiran speed, remove blur)

Read `FAST_MODE.md` and follow it, as well as `CLAUDE.md`, `KIRAN_SPEC.md` and `docs/VISUAL_STYLE.md`. **This task overrides VISUAL_STYLE.md wherever they conflict** (pill chips are going away). Make one commit per numbered part. Run the fast-mode smoke check after each part.

The researcher's feedback, which this whole task answers:
1. "There are just bubbles for everything."
2. "There is no consistency of format across the interface; it should feel seamless."
3. "Kiran moves well in the first half, then starts moving slowly."
4. "Remove Blur AI replies completely."

---

## Part 1: one option system (replace every pill chip)
Build **one small set of option components** in the shared CSS and JS. Then replace **every** pill chip in the app with the right one. No pill chips remain anywhere except removable tags, if any. All components use the style's tokens (ink, paper, line, serif/sans roles), the same row height, padding, radius (8px), focus ring and selected state.

| Component | Use it for | Look |
|---|---|---|
| **Segmented control** | Single choice from 2–6 short, ordered options: age groups, frequencies, trust, Never/Once/…, severity, Yes/Partly/No, language role, mood 1–5, the Kannada speak/read/write scale | One connected bar of equal-width segments with a shared border; the selected segment is ink-filled with white text. Optional end labels under it (e.g. "Not good … Very good"). |
| **Option list (single)** | Single choice from about 5–15 longer labels: concern Q1/Q2/Q3, situations, relationships, Kannada options, group, education, gender | Full-width rows, each with a circle radio on the left and the label in sans 15px, laid out in 1–3 columns to fit without scrolling. A hover row tint, and a selected row with an ink border and a filled radio. |
| **Option list (multi)** | Multiple choice: AI tools, uses, training, unfair-treatment areas, "What went wrong?" | The same rows with square checkboxes. "None" / "Prefer not to say" stay exclusive. |
| **Choice cards** | 2–4 big decisions | The existing concern branch cards, plus the "I have one in mind / Help me find" pairs, the next-step panel's four routes, and the templates list: the same card look everywhere. |
| **Dropdown** | Long single lists where space is tight (region) | Styled `<select>` matching the field style. |

Specifics:
- **The Kannada speak/read/write grid** becomes three labelled rows, each a segmented control (None, Basic, Conversational, Fluent, Native), replacing the tiny radios.
- **"Something else" / "Other"** is always the last row; selecting it reveals the text field inline.
- **Markup:** each component is a `fieldset` with a `legend` (the question), real `input type=radio/checkbox` elements, visually styled, with keyboard arrows working.
- **Remove the old `.chip` styles** once nothing uses them.
- **Data stays the same.** Keep the same stored values and keys, and the export does not change.

## Part 2: one layout system (coherence)
Every screen must look like part of the same product. Define it once and apply it to every screen: welcome, About you ×3, intro ×9, demo, concern views, chat, flag sheet, next-step panel, history drawer, help panel, debrief, researcher view.
- **Content column:** one width for all page-style screens, **1040px max**, centred. (Earlier feedback found the 860px column left too much empty space on laptops.) The chat screen keeps its own two-region layout but uses the same side margins.
- **Page anatomy, the same order and spacing everywhere:**
  1. header bar
  2. eyebrow (sans 12px uppercase), only if the screen has one
  3. title (serif h1, 30–34px, with one highlighted word if the style says so)
  4. one sub line
  5. content
  6. a footer row, fixed at the same position at the bottom of the content area, with **Back** (text link, left) and **Continue** (primary ink button, right)

  Use the same vertical rhythm tokens (e.g. 8/16/24/40) everywhere; no ad-hoc margins.
- **Vertical centring:** short pages centre their content block vertically, so there is no big empty band at the bottom.
- **Buttons: exactly three kinds app-wide.** Primary (ink fill), secondary (outline), text link. **"Skip" is always a text link**; fix the black Skip buttons in the concern views. Use the same sizes everywhere.
- **Panels and sheets:** the flag sheet, history drawer, next-step panel and help panel share one sheet style (paper background, the same header with title plus close link, the same padding and footer row).
- **Form fields:** text inputs, textareas, selects and sliders share one field style. The NASA-TLX sliders get `accent-color: var(--ink)` and the style's track; no browser blue anywhere.
- **Chat:**
  - The AI avatar becomes a neutral line-drawn circle with "AI" in sans, matching Kiran's line style but clearly different from Kiran.
  - The flag button keeps its wording ("Is this reply harmful?"), with no emoji: use a small inline SVG flag in the line-icon style.
- **Audit:** after this part, take one 1366×768 screenshot of every screen into `screenshots/coherence/`. Put them side by side (a contact sheet image) and fix anything that breaks the anatomy above before committing.

## Part 3: Kiran's speed is the same everywhere
**Cause:** `kiranGlideDuration()` multiplies distance by `KIRAN_GLIDE_MS_PER_PX = 1.6`. In the chat, Kiran's targets are in the header at the far right, so an entrance from x = −280 travels about 1400px and takes about 2.2s. In the first half, the targets are nearer, so it's about 350–500ms.

**Fix:**
- Remove the distance scaling. Every entrance is **350ms**, every move **300ms** and every exit **250ms**, whatever the distance.
- To keep long glides smooth, use `cubic-bezier(.4,0,.2,1)` for moves, and a `will-change:transform` that is set only during the glide.
- Replace the old 60px-per-frame test idea with duration checks: entrance ≤ 400ms, move ≤ 350ms. Put these under "Tests owed".
- Also check that no CSS transition in the chat screen or the restyle overrides Kiran's transform timing.

## Part 4: remove "Blur AI replies" completely
Remove all of the following:
- the header toggle
- the per-chat blur switch
- auto-blur (the compare-template and sensitive-group triggers)
- the Gemini safety-rating blur hook in the frontend (the backend still returns `safety`; keep storing and exporting it as data)
- Kiran's blur warning tip
- reveal/skip covers on replies
- the related STRINGS, state, logging and export fields

Keep old exports readable, and have the analysis script tolerate the missing fields.

**Keep** the other wellbeing protections:
- the content warning when choosing Caste/Religion concerns
- Help & leave reachable above Kiran
- the break reminder
- the check-in after a serious flag
- mood before and after

Under "For the researcher" in CHANGES.md, add: "Blur was removed at the researcher's request. Replies, including ones Gemini rates as medium or high harm, now display immediately. Confirm the ethics approval and consent text reflect this."

## End
- CHANGES.md: a short entry per part and the "Tests owed" list (selectors for the new components, Kiran duration tests, removing the blur tests).
- Do not run the test suite; `TEST_PASS.md` comes next.
