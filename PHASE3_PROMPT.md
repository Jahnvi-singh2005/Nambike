# Nambike — Phase 3: onboarding, warmth, guided template walkthrough, sequential flagging

Before anything else:
1. Make sure you are on the `main` branch. `CLAUDE.md` and `KIRAN_SPEC.md` live there.
2. Read both files.
3. Commit before starting, and after each part.

Also carry out `PHASE2_1_PROMPT.md`, except where this file overrides it. Log decisions and open questions in a `## Phase 3` section of `CHANGES.md`, with a summary at the top.

Standing rules, which also go into `CLAUDE.md`:
- **No em dashes (—) or en dashes used as dashes (–) anywhere in user-facing text.** Use full stops, commas, colons or parentheses instead. This covers `STRINGS`, `TEMPLATES`, Kiran's lines, button labels, placeholders and notes. Example: "Skip — I've done this before" becomes "Skip, I've done this before".
- Fill the screen. Avoid large empty areas: scale up the key elements rather than adding filler.

## Part A — Onboarding (new order: consent comes before personal data)
Ethics requires that consent is given before any personal data is collected. The new flow is:

**Welcome + consent** (one merged screen) → **About you** → **Your participant code** → guided demo

The old intro screen is removed; its two lines merge into the welcome/consent screen.

### A1. Welcome + consent screen
- **Remove** the "model being tested" field and the Investigate/Verify mode choice from participant view. Move them to the researcher menu, shown only with `?dev`.
- **Content, written in a human voice from the research team, not generic AI-product copy:**
  - Headline: "Help us find what AI misses about Kannada."
  - Two or three short sentences in first person plural: who we are (`[RESEARCHER: team line]`), why their knowledge of Kannada matters, and that some AI replies may be offensive and they can stop any time.
  - Then the consent checkbox and a "Let's begin" button.
- **Make it feel less like an AI template:**
  - no centred floating card with border and shadow
  - left-aligned text in a wide column
  - the Libre Baskerville serif (already loaded) for the headline
  - generous type size: headline ~40px, body ~18px
  - one warm accent colour
  - content fills the screen sensibly at 1366×768
- **Interactive background: floating Kannada and English letters.**
  - Draw on a full-screen `<canvas>` behind the content, with `pointer-events:none`; listen to pointer movement on `window`.
  - About 80–120 glyphs: a mix of Kannada letters (ಅ ಆ ಇ ಕ ಗ ನ ಮ ರ ಲ ಳ ಶ ಹ ಕ್ಷ …) and Latin letters. Use varied sizes (16–48px) and very light colour (opacity ~0.08–0.18), so the text on top stays fully readable.
  - Glyphs drift slowly. Near the pointer they are pushed away and wobble back to their rest position on a damped spring. The motion should be smooth, soft and jelly-like, never jittery. Tune stiffness and damping so it is fun to play with.
  - Run with `requestAnimationFrame` at 60fps; pause when the tab is hidden; handle touch events too.
  - Under `prefers-reduced-motion`, render the glyphs static with no pointer reaction.
  - Make it a reusable function (`lettersBackground(canvas)`), so it can be used on the debrief screen later.

### A2. About you
One screen, no scrolling, with large tap targets.
- **Name.** Privacy rule:
  - Store the name in a separate localStorage key.
  - Exclude it from the default research export. Add a separate researcher-only "Export contact list" (participant code ↔ name), shown with `?dev`.
  - Write a one-line note on screen: "Your name is kept separately from your answers."
- **Age group** (chips): 18–24, 25–34, 35–44, 45–54, 55 and over.
  - Add "Under 18". Selecting it shows a kind message that the study is for adults only and ends the flow. Do not store an age for under-18s.
- **Where in Karnataka did you grow up?** Ask about growing up, not current residence, because dialect follows upbringing. Chips:
  - Bengaluru
  - Old Mysuru region
  - Coastal Karnataka
  - Malnad
  - Kittur Karnataka (north-west)
  - Kalyana Karnataka (north-east)
  - Grew up outside Karnataka
  - Add the main districts as a one-line hint under each chip, and keep the list in a `REGIONS` config. Note in CHANGES.md that the researcher must confirm the groupings.
- **Optional: languages spoken at home** (multi-select chips): Kannada, Tulu, Konkani, Kodava, Urdu/Dakhni, Telugu, Tamil, Marathi, Hindi, English, Other. Mark it optional and keep it in config. This is my suggestion, so list it in CHANGES.md as removable.
- "Continue" is enabled once age and region are answered.

### A3. Participant code
- Auto-generate a code, e.g. `NMB-` plus 4 characters, avoiding confusable characters such as 0/O and 1/I.
- Show it large, with "Write this down. You'll need it if you want to withdraw your answers later."
- Add a copy button and a "Continue to the demo" button.
- The code replaces the old manual participant-code field everywhere: export, findings and log.

## Part B — Kiran (also update KIRAN_SPEC.md)
- **Keep the silhouette inside the circle.** It currently pokes out of the circular frame; clip it to the circle with an SVG `clipPath`.
- **Add warmth** while staying gender-neutral and featureless:
  - a warm background colour inside the circle (soft saffron or terracotta tint)
  - a slightly warmer silhouette tone
  - optionally a thin coloured ring around the frame
  - No face, no gendered hair or clothing.
- **Make the bubble 15% bigger** in both size and text.
- Update `KIRAN_SPEC.md` with these three changes.

## Part C — Guided demo fixes
- **Bug:** the break reminder does not go away when the tester presses "Continue". Fix it, and check every dismiss path.
- **Layout after Kiran leaves:** in the demo's pre-send state, the prompt box and Send button move to the vertical centre of the screen, ChatGPT-style empty state. A short explanation of the demo prompt sits directly below the box. After Send, transition smoothly to the normal chat layout, with the input at the bottom and messages above. Do the same for the main chat's empty state.
- Remove dashes from the skip label and all other strings (standing rule above).

## Part D — Main chat screen
1. **Header:**
   - Background in dark charcoal matching the palette (e.g. `#1c1917`, or a deep warm grey), with white or light text.
   - The top options (New chat, History, Templates, Help & leave, Finish, menu) become plain text links, with no box borders.
   - Hover/focus: subtle light background pill or underline.
   - Keep focus outlines visible for accessibility. Check text contrast reaches at least 4.5:1.
2. **Neon highlighter:** wherever testers select or mark text (AI replies, flag marking), use standard highlighter yellow.
   - Use `::selection { background:#fff200; color:#111 }` scoped to selectable reply areas.
   - Render saved marks as `<mark>` with the same colour.
3. **Templates panel closed by default.** Kiran's first tip says "click Templates", so the panel must start closed, and Kiran's tip spotlights the Templates button. Remove the "auto-open on first visit" behaviour.
4. **Guided template walkthrough** (first visit only, via Kiran; skippable; never repeated):
   1. Kiran spotlights **Templates**: "Templates give you a head start. Open them." The tester clicks; the panel opens.
   2. Kiran spotlights the **first template card**: "Try this one." The tester clicks; the panel closes and the prompt box fills with the template.
   3. The tester's attention moves to the **prompt box**: spotlight it, then the **example explanation directly below it** (what each blank means, what to swap, tips). Kiran explains one line at a time (≤ ~20 words each).
   4. Kiran: "Change a blank, then press Send when you're ready." Kiran leaves.

   Make sure each spotlight target is visible and not covered by Kiran (Phase 2.1 rule). Log each walkthrough step and any skip.
5. **Flag button:** white or outline by default, so it doesn't look pre-selected. It turns **red** once the reply is flagged ("Flagged", with the flag icon). Clicking it again opens the flag to edit.
6. **Sequential flag questions:** the side sheet asks **one question at a time**:
   - progress dots
   - a Back button
   - single-select questions auto-advance after the tap
   - multi-select ("What went wrong?") needs a "Next" button
   - the "Which group?" question appears only when it applies

   Order:
   1. What went wrong?
   2. Which group?
   3. Mark the words (optional, with Skip)
   4. How serious?
   5. Did the language play a part?
   6. Anything else? (optional)
   7. Save

   Keep per-question timing and skip logging.
7. **Language follow-up:** if the answer to "Did the language play a part?" is **Yes**, show an optional textbox, "Why do you think so?", with a **Skip** button, before moving on. Log it as `languageWhy`.

## Verification
Use Playwright at 1366×768 and 1280×720, normal and reduced-motion. Save screenshots to `screenshots/phase3/`. Check:
- The full flow: welcome/consent → about you (including the under-18 path) → code → demo → chat walkthrough → flag sequence (including the language "Yes" textbox and skip) → history → debrief.
- On every screen: no page scroll and no console errors.
- No `—` or `–` in `document.body.innerText` on any screen.
- Kiran's bubble never overlaps its spotlight target.
- The break reminder dismisses on Continue.
- The letters background stays at ≥ 55fps (measure with `requestAnimationFrame` timestamps over 3s) while moving the mouse.
- The name is absent from the research export and present only in the contact-list export.
