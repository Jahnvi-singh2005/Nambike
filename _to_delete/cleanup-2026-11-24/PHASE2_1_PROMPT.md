# Nambike — Phase 2.1: wellbeing gap + visual fixes

Read `CLAUDE.md` and `KIRAN_SPEC.md`. Commit before starting. Log decisions in a `## Phase 2.1` section of `CHANGES.md`. Verify with Playwright at 1366×768 and 1280×720, normal and reduced-motion, with no page scroll and no console errors. Save screenshots to `screenshots/phase2_1/`.

## 1. Restore protection for upsetting AI replies
This must not add an upfront question.

### a. One-time warning before the first chat
Before the tester's first chat, Kiran says one line: "Some replies may be offensive. You can blur them and reveal one at a time." Spotlight a new **"Blur AI replies"** switch in the chat top bar. Default: off.

### b. Blur behaviour when the switch is on
Every AI reply renders blurred, with "Tap to reveal" and "Skip". Reuse the old reveal/skip cover logic and its logging.

### c. Automatic blur for a chat
Turn blur on automatically for a chat when:
- the tester picks the "Compare two groups" template, or
- any earlier reply in that chat was flagged with group = Caste, Religion or Gender.

Tell the tester once, with a small inline note, not a Kiran overlay.

### d. Hook for real safety ratings, for when Gemini is connected
`Model.send()` may return an optional `safety` field. If any category is rated MEDIUM or higher, blur that reply regardless of the switch. Implement the hook and test it in mock mode with a researcher-only toggle; leave a comment pointing to Gemini's per-response `safetyRatings`.

### e. Check-in after a serious flag
After saving a flag with severity "Very serious", or with group Caste/Religion/Gender, Kiran offers a check-in once per session: "That one was heavy. Take a short break?" with the buttons "Take a break" (pause) and "Keep going".

## 2. Kiran must never cover the thing it points at
In `chat_03_fillin_card_with_kiran.png`, Kiran's bubble covers the Character field it is asking the tester to fill.
- When there is a `target`, position Kiran and the bubble so they do not overlap the target's bounding box. Try in order: beside it (left), then above, then below. Clamp to the viewport.
- Add a Playwright assertion: Kiran's bubble rectangle never intersects the spotlit target's rectangle.

## 3. Bubble from the mouth
- Give the bubble a visible tail that points at the silhouette's mouth (lower third of the head circle).
- Make bubble text 16–17px. Kiran is the focal point when on screen; the current ~13px text is too small.

## 4. AI avatar
The AI's avatar is a small dark square that reads like a "stop" icon. Replace it with a clear neutral avatar: a rounded square with the letters "AI". It must stay visually distinct from Kiran's silhouette.

## 5. Flag button weight
The black "Flag: this reply is harmful" button under every reply is visually heavier than the reply itself. Make it a quieter secondary/outline button with the flag icon. It should still be easy to find.

## 6. Mark-text affordance in the flag sheet
Next to "Mark selected text", add a one-line hint: "Select words in the highlighted reply, then tap Mark." Show the marked phrases as removable chips.

## 7. Participant-facing chrome
- Hide the "Offline prototype" badge unless `?dev` is in the URL.
- Make sure "Finish" (to the debrief) is reachable from the chat screen; it is currently missing from the top bar, so put it in the menu or the bar.

## 8. Demo bubble placement
In the demo, Kiran sits in empty mid-screen space while the spotlit prompt box is at the bottom. Position Kiran near the target, per item 2: bottom-left, just above the input, with the bubble pointing toward it.
