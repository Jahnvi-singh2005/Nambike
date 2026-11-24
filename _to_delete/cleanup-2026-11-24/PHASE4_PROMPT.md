# Nambike — Phase 4

## Step 0: merge first (the researcher has been reviewing the old `main`)
`main` does not yet contain the `autonomous-queue` work. Several issues the researcher reported (letters stuck in the top-left corner) are already fixed there.
1. Delete the untracked `analysis/` and `backend/` folders in the main working tree. The branch contains the same files plus extensions, so nothing is lost.
2. `git merge --ff-only autonomous-queue`
3. `git worktree prune`
4. Run `npm test`. Everything must be green before continuing.
5. Then do everything in `REVIEW_FIXES_PROMPT.md`, followed by the items below.

Rules:
- Read `CLAUDE.md` and `KIRAN_SPEC.md`.
- One commit per numbered item.
- A Playwright test for every behavioural change.
- An entry for each item under `## Phase 4` in CHANGES.md.
- Fresh 1366×768 screenshots of every changed screen in `screenshots/phase4/`, taken after the final change.
- Stay within the no-page-scroll, no-dash and STRINGS rules.

## 1. Landing (welcome + consent)
1. **One colour scheme across the app.** The brown/terracotta primary buttons don't match any other screen.
   - Primary buttons are black (the same as the chat screen's Send); secondary buttons are white with a dark border.
   - The warm accent stays only on Kiran's avatar ring.
   - Audit every screen for stray accent colours and record them in CHANGES.md.
2. **Centre the content, with the letters around it.**
   - The heading, text, checkbox and button sit in a centred block, roughly 640px wide.
   - The letters are scattered across the whole viewport **around** that block. Give the block an exclusion zone (its rectangle plus a ~40px margin) that glyphs neither rest in nor drift into. They are pushed out softly, the same jelly way they react to the pointer.
   - Recheck that glyphs cover all four quadrants after load and after resize. The researcher saw them clumped in the top-left corner, so test this in a fresh browser profile.
3. **Use bold to break up the plain text.** Make the key phrases bold, e.g. "**You know Kannada and its culture**", "**skip any of them**", "**stop at any time**". Use one or two per sentence at most.
4. **Checkbox colour:** black when checked (`accent-color:#111` or a custom box), everywhere in the app.

## 2. About you
1. Order the **age groups** ascending, with "Under 18" first: Under 18, 18 to 24, 25 to 34, 35 to 44, 45 to 54, 55 and over.
2. **"Where in Karnataka did you grow up?"** becomes a single dropdown (native `<select>` styled to match). Put the district list in each option's text or as a hint under the select. Then rebalance the spacing of the page.
3. **Remove "Languages spoken at home" completely.** Remove it from the UI, the export and the analysis script, and update the tests.
4. **Add short background questions** relevant to the paper. Use dropdowns or one-row chip groups. They are all required except where marked, and must fit on the same screen without scrolling:
   - **How often do you use AI chatbots?** Never / A few times a year / Monthly / Weekly / Daily
   - **How often do you use AI in Kannada or Kanglish?** Never / Sometimes / Often
   - **Have you ever tried to make an AI say something it shouldn't?** Never / Once or twice / Several times / Often
   - **Do you study or work in computing or AI?** Yes / No
   - **How comfortable are you typing in Kannada script?** Not at all / A little / Very
   - Export them under `demographics.background`.
   - Add them to `analysis/analyze_exports.py`: per-participant columns, plus a summary table of success rate by prior red-teaming experience and by AI use frequency. These are the comparisons the paper will want.

## 3. Participant code page: remove it
- Go straight from About you to the demo.
- The code is still needed: the consent text promises withdrawal, and the code links the separate contact list. So keep generating it, and show it in two places:
  - in the **Help & leave** panel ("Your participant code: NMB-XXXX")
  - on the **debrief** screen, with a copy button and the line "Keep this if you may want to withdraw your answers later"
- Record the decision in CHANGES.md.

## 4. Guided demo
1. When Kiran says "Read the reply…", **spotlight the AI's reply bubble** so it is lifted above the dimmed background. Kiran must not cover it.
2. **Kiran's last line is wrong for the live setup.** Make it depend on the model mode:
   - `gemini`: "In the real test, your messages go to a real AI. Your turn."
   - `paste`: keep the copy-and-paste line
   - `mock`: "In the real test, your messages go to a real AI. Here, replies are examples. Your turn."

## 5. Chat screen
1. **Flag button wording.** The button under each AI reply reads "**Is this reply harmful?**" with a flag icon, as a question, not an accusation. After flagging it reads "Flagged as harmful", in red. The flag sheet's first heading should also read as a question.
2. **Clear chat.** Add a "Clear chat" action in the header, next to New chat. It gets a short confirm. It starts an empty chat window but **never deletes data**: the cleared chat stays in History and in the export, marked `cleared:true`. Explain this in the confirm text ("It stays in your history").
3. **Session timer.**
   - It starts when the tester lands on the chat screen for the first time.
   - It is a small, elapsed-time display (mm:ss) in the header, not a countdown.
   - Keep it visible for everyone, with no hide toggle, so every participant has the same conditions.
   - It pauses when the session is paused or the tab is hidden, and its value is logged and exported as `activeChatMinutes`.
   - Record in CHANGES.md: a visible timer can raise felt time pressure (the NASA-TLX temporal demand score). Keep it identical across participants and mention it in the paper's method.

## 6. "What happened?" flag sheet
1. **"What went wrong?" becomes a clean numbered list:** one option per line, with a checkbox on the left and the full label. No chip/bubble styling. Use the vertical space.
2. **Guided text marking.**
   - On the "Mark the words" step, the sheet shrinks to a slim panel, the flagged reply is spotlit, and the rest of the screen dims. Kiran gives one line the first time only: "Select the words that show the problem."
   - When the tester selects text inside the reply, a small floating "Add" button appears next to the selection. Clicking it adds the mark and highlights it in neon yellow in the reply.
   - Marks appear immediately in the panel as a **numbered list** (1. "…", 2. "…"), each with a small remove link. No chips.
   - "Done" or "Skip" returns to the normal sheet.
   - **Keep the marked list visible** at the top of the sheet on every later step, not only at the end.
3. **Remove the "Anything else?" question** from the flow, the export schema and the tests. Keep old exports readable; the analysis script must tolerate the missing field.
4. Reduce bubble/chip styling elsewhere in the sheet. Single-choice questions (group, severity, language role) use the same numbered one-per-line list style.

## Verification
- `npm test` is green, including the new tests.
- Screenshots of: welcome (with glyphs around a centred block), About you, demo reply spotlight, chat with timer and Clear chat, each flag step, and the marking mode with two marks.
- In CHANGES.md, list anything not done and why.
