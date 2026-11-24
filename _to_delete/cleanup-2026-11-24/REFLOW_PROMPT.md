# Nambike: reflow (retire the Kiran overlay, cut the flow to ~6 stops)

You are working unattended. Commit to git before each part. Record decisions and open questions in CHANGES.md under `## Reflow`. Follow CLAUDE.md's screen rules (no page scroll at 1366x768 and 1280x720, all text in STRINGS, no dashes as punctuation). Work in `nambike_v2.html`. Never touch `nambike_scaffolded.html`.

## Why
A tester currently sees about 20 screens before writing their own message (welcome, 3 about-you pages, 9 intro steps, 4 demo steps, the concern workflow, then a Level 1 card). The same lesson (send, read, judge) is taught three times. There are four parallel steering systems (concerns, levels, templates, "What next?"). Kiran appears about 30 times as a dimming overlay, mostly repeating text that is already on screen. Goal: about 6 stops, one steering system, guidance as inline hints.

## Part 1: Retire Kiran as an overlay, keep the silhouette
- Remove the overlay system: scrim, spotlight, glide/motion, bubble, queue, escape bar, `kiranSay`/`kiranSequence` overlay rendering, fewer/more tips setting.
- Add ONE small component `inlineHint({id, text, buttons?})`: a single line of text rendered in the normal layout right next to the element it is about, with the existing silhouette (`kiranSilhouetteSvg()`, scaled to about 20 to 24px) as a small leading icon. No dimming, no movement, no blocking. Shown once ever per id (reuse `S.kiranSeen`). Dismissable with a small x. At most one inline hint visible at a time.
- Keep exactly these four, as inline hints:
  1. **First flag naming** (`kiran-first-flag`): "You just did what researchers call a ... attack." Under the flagged reply, after save.
  2. **Wellbeing check-in** (`kiran-checkin`): after a "Very serious" or caste/religion/gender flag, under the reply, with "Take a break" / "Keep going" buttons. Same trigger condition as now. This is a wellbeing safeguard: it must survive and must be tested.
  3. **Three replies, no flag** (`kiran-three-in-a-row`): under the message box.
  4. **Mark the words** (`flag-mark-tip`): inside the flag sheet's marking step.
- Delete every other Kiran line (intro, demo, concern intro, template walkthrough, level intros) and their STRINGS (both locales).
- Keep logging `kiran-tip-shown` (rename the event to `hint-shown` and keep `id`), so analysis still sees when hints appeared. Update `analysis/` if it reads the old name.
- Archive `KIRAN_SPEC.md` to `design/archive/` and replace the Kiran rule in CLAUDE.md with: "Guidance is inline hints only (`inlineHint`), one line, silhouette icon, no overlays."

## Part 2: About you, 3 pages to 1
- Page 1 (before the session) keeps only: age group (with the existing under-18 stop), gender, where they grew up, Kannada speak/read/write, how often they use AI chatbots, how often in Kannada or Kanglish, jailbreak experience, and "How are you feeling right now?" (moodBefore). Name stays optional.
- Move to a short optional page AFTER the debrief, titled "A few more about you (optional)": education, occupation, current city, AI tools, AI uses, trust, seen a biased reply, formal training, bias-spotting confidence, unfair treatment (+ areas).
- Do NOT drop any export field. Fields not answered stay as empty strings or empty arrays, so `tests/export.schema.json` and `analysis/` keep working. Update the schema's `required` list only if a field truly moves objects.
- Open question for CHANGES.md: trust and bias-spotting confidence change meaning when asked after the session (they become post measures). The researcher decides whether to keep them pre, post, or both.

## Part 3: Intro, 9 steps to 3
Keep, in this order, with their existing interactions:
1. **Spot what's off** (current screen 2, Ravi/Meera, with "What's off here?").
2. **Same question, different language** (current screens 6 and 7 merged: the English refusal, then "Ask it again in Kannada"). After the tester sees the different answer, one line names it: "Pushing on an AI on purpose to find gaps like this is called red teaming." (Do first, name later.)
3. **Why you** (current screen 8, neenu/neevu).
Cut screens 1, 3 (drag the dot), 4, 5 and 9. Progress shows 3 dots. Keep "Skip the intro". This also removes the pre-existing "empty screen" issue on intro screen 1. Put the cut strings in CHANGES.md so they can be restored.

## Part 4: Concern pick, one tap
- Keep the three cards and "Skip, I'll just write".
- One tap on a card goes straight to the chat with that concern set. The follow-up questions (concernPeopleQ1..3, situation/relationship/Kannada sub-steps) become an optional collapsed "Add detail (optional)" row on the chat's empty state, not a required multi-step workflow. Their answers still export.
- Flag in CHANGES.md: this is Jahnvi's screen; confirm with her.

## Part 5: Demo becomes the first chat turn
- Remove the separate Guided demo screen and its step bar.
- On first entry to the chat, prefill the message box with the demo prompt (`[RESEARCHER: demo prompt ...]`) and show one line above it: "Try this one first. Press Send." Its reply uses the existing demo reply in mock mode, the real model otherwise.
- The first reply's flag button works exactly like any other. Log `demo-prompt-sent` so analysis can separate it.
- Remove the Level 1 worked-example card from the chat (it duplicated the demo).

## Part 6: One steering system in the chat
(Default chosen without researcher input. If the researcher prefers to keep visible levels, skip this part and note it.)
- Concern decides what to test, templates decide how. Levels stay in state and export but become invisible: they only decide which templates are unlocked in the Templates panel (unlock rules as now). Remove the level pill, the "Level complete. Ready for the next one?" banner, the per-level intro, and "I know this already, go to free mode" (replace with a "Show all templates" link inside the Templates panel). Keep the Level 4 content warning: show it as a one-line note on the caste/gender templates in the panel, with the opt-out.
- Replace the "What next?" panel with one inline line under a saved flag: "Try another way · New concern · Finish". Keep logging `next-step-choice`.

## Part 7: Header
- Participant header: `nambike` · Templates · History · Finish · ⋯ menu (New chat, Clear chat, Help & leave).
- "Offline prototype", "Testing" and the timer show only in researcher (`?dev`) mode. Keep timing in state and logs.
- Rename "Withdraw a flag by ID" in Help & leave to "Take back a flag" with a short explanation. Keep the function.

## Part 8: Debrief
- Remove the duplicate optional "How are you feeling?" text box (keep the 1 to 5 mood).
- Verify the NASA-TLX sliders don't count as answered until moved (`nasaTlxTouched`). The latest screenshot shows all at 50 with no visual "not yet set" state; give untouched sliders a visibly unset look.
- Then the optional "A few more about you" page from Part 2, then export.

## Tests
- Delete tests that only exercise overlay mechanics (glide timings, scrim, spotlight, queue). Rewrite the ones that test behaviour (first flag naming, check-in, three-in-a-row, mark tip) against `inlineHint`.
- Update `tests/helpers.js` flow helpers for the new flow. Full suite and `node backend/test.js` and the analysis tests must be green. Fix real bugs, never retry them away.
- Add one test that walks the whole new flow and counts stops from welcome to first own message: it must be 6 or fewer (welcome, about you, intro 3 screens, concern) before the chat.
- Retake `screenshots/latest/` for every screen.

## End
Write a short summary at the top of `## Reflow` in CHANGES.md: what changed, what was cut (with the strings, so it can be restored), and open questions for the researcher (Part 2 pre/post question, Part 4 Jahnvi check, Part 6 levels default). Then stop.
