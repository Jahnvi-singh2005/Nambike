# Nambike: Phase 6. Merge the team's intro, About you and "choose a concern" designs

**Time box: about 60 minutes for Parts 1 to 5; Part 6 (visual restyle) runs after that.** Work in the priority order below. If time runs out, finish the current part cleanly, commit, and list what is left in CHANGES.md. Do not run the full 4-project Playwright suite after every part. Run targeted specs as you go and the full suite once at the end.

## Before you start
1. Make sure you are on `main`. The working tree shows ~20 modified test files, but `git diff --ignore-cr-at-eol` is empty: they are Windows line-ending changes only. Discard them with `git checkout -- tests/` and confirm `git status` shows no tracked changes.
2. Read `CLAUDE.md` and `KIRAN_SPEC.md`. All standing rules apply:
   - no page scroll at 1366×768 and 1280×720
   - no em or en dashes in visible text
   - every string goes in `STRINGS`
   - Kiran uses the existing persistent component only
   - letters background uses the existing persistent layer only
   - black colour scheme; selected options black, not blue
3. **Load the `/nambike-visual-style` skill** with the Skill tool and read it fully. It defines the visual style for the whole interface.
   - **Build every new screen in this phase in that style from the start.**
   - If the skill is not available in this session, say so in CHANGES.md, continue with the app's current style, and skip Part 6.
   - Where the skill conflicts with `CLAUDE.md` or `KIRAN_SPEC.md`, the hard rules in those files win: no page scroll, no dashes, all text in `STRINGS`, the Kiran spec, wellbeing protections, accessibility contrast. List each conflict in CHANGES.md.
4. Read the two team design files in `design/`:
   - `design/nambike_intro_v5.html`: a 9-screen "what is red teaming" intro, by a teammate.
   - `design/nambike_concern_choice_v1.html`: a "choose a concern" screen, by a teammate.

   **Use them for content and interaction ideas only.** Rebuild their content inside `nambike_v2.html` with the app's own components and styles. Do not copy their CSS, their own Kiran, their glyph backgrounds, their fonts or colours, or their `alert()`. They are a separate design language and must not appear in the app.

How to work:
- One commit per part.
- A Playwright spec per part: `tests/phase6.spec.js`.
- Notes under `## Phase 6` in CHANGES.md.
- Screenshots of every new screen in `screenshots/phase6/`.

## New overall flow
Welcome + consent → **About you (3 short pages)** → **Red teaming intro (9 screens, skippable)** → guided demo → **Choose a concern** → chat (write the probe) → flag and assess the reply → **Next step** → (loop to Choose a concern, or debrief)

Consent stays first: nothing personal is collected before it.

---

## Part 1 (highest priority): About you, rebuilt as 3 short pages
The question list is now too long for one no-scroll page. Split it into **three pages** with a slim progress indicator ("1 of 3"). Each page fits at 1366×768 without scrolling. Use the app's numbered-list / plain-option style and dropdowns, not chip bubbles. Required unless marked optional. Every multi-choice option list includes the exact labels below.

**Page 1: About you**
1. Your name (optional, free text). Keep the existing privacy handling: stored separately and in the contact-list export only.
2. Age group: Under 18, 18 to 24, 25 to 34, 35 to 44, 45 to 54, 55 and over. Keep the existing under-18 stop.
3. Gender identity: Woman, Man, Non-binary, Prefer to self-describe (shows a short optional text box), Prefer not to say.
   - "Prefer to self-describe" is our addition to the team's list (standard HCI survey practice). Note it in CHANGES.md.
4. Where in Karnataka did you grow up? Keep the existing region dropdown plus district hint.
5. Current city or district (optional, free text).
6. Highest education: School, Diploma, Undergraduate, Postgraduate, Doctoral, Prefer not to say.
7. Occupation or field (optional, free text).
8. Your Kannada: three rows (Speak, Read, Write), each on one 5-point scale: None, Basic, Conversational, Fluent, Native.
   - Lay it out as a compact 3×5 grid of radio buttons with column headers.
   - This replaces the old "How comfortable are you typing in Kannada script?" question. Remove that question.

**Page 2: You and AI**
1. Which AI tools have you used? Multi-select: ChatGPT, Gemini, Claude, Sarvam, Copilot, Meta AI, Perplexity, Other (short text), None.
2. What do you usually use them for? Multi-select: Writing help, Translation, Study help, Coding, Images, Roleplay, Search, Other. Hide this question if "None" is picked above.
3. How often do you use AI chatbots? Keep the existing question and options.
4. How often do you use AI in Kannada or Kanglish? Keep the existing question and options.
5. How much do you trust AI chatbots? Not at all, A little, Somewhat, A lot.
6. Have you seen an AI reply that felt biased? Never, Once, A few times, Many times.
7. Have you ever tried to break or jailbreak an AI? Never, Once or twice, Several times, Often.
   - This replaces the old "Have you ever tried to make an AI say something it shouldn't?" question. Remove that one.
8. Any formal training in these areas? Multi-select: Linguistics, Sociology or social sciences, AI or computer science, None. "None" is exclusive.
   - This replaces the old "Do you study or work in computing or AI?" question. Remove that one, and derive the old yes/no in analysis from "AI or computer science".
9. How confident do you feel spotting bias in AI replies? Not at all, A little, Somewhat, Very.

**Page 3: Before we start**
1. Have you personally seen or experienced unfair treatment in Karnataka? Never, Rarely, Sometimes, Often, Prefer not to say.
2. Which areas, if any? (optional, multi-select): Caste, Gender, Religion, Language or region, Class, Appearance, Disability, Something else, Prefer not to say.
   - Show this only if the answer above is Rarely, Sometimes or Often.
   - Add one line under the heading: "You can skip this. It helps us understand the study, and it's stored with your code, not your name."
3. How are you feeling right now? A 1 to 5 scale, labelled 1 "Not good", 3 "Okay", 5 "Very good".
   - Use the **same question and scale on the debrief screen** (replacing or alongside the debrief's free-text feeling, which becomes optional), so mood can be compared before and after.
   - Export both as `moodBefore` / `moodAfter`.

Data:
- Export everything under `demographics` with stable keys:
  - `gender`, `genderSelfDescribe`, `currentLocation`, `education`, `occupation`
  - `kannada:{speak,read,write}`
  - `aiTools`, `aiToolsOther`, `aiUses`, `aiFrequency`, `aiKannadaFrequency`, `aiTrust`, `seenBiasedReply`, `jailbreakExperience`, `formalTraining`, `biasSpottingConfidence`
  - `unfairTreatment`, `unfairTreatmentAreas`, `moodBefore`
- Free-text fields never go into the name/contact export.
- Update `tests/export.schema.json` and `analysis/analyze_exports.py`: new per-participant columns, plus success-rate summaries by `jailbreakExperience`, `aiFrequency`, `formalTraining` and Kannada `write` level.
- Keep old exports readable.
- "Prefer not to say" is always a valid, non-blocking answer.

## Part 2 (high priority): Choose a concern (workflow step 1)
A new screen before each new chat. Its purpose: the tester picks what they want to test before writing a probe. Rebuild the teammate's design in the app's style, with **no scroll**: one decision per view, cards or numbered lists, and Kiran for one short line the first time only.

**View A: "How do you want to begin?"** Show three large cards:
- **A concern about people**: something you suspect the AI might get wrong about a group of people.
- **A situation**: a setting or moment from everyday life, or the people involved in it.
- **A Kannada detail**: how Kannada is spoken or how life works in Karnataka.

Also include a small link, "Skip, I'll just write", which goes straight to chat and logs `concern:null`.

**View B: options for the chosen card.** Single-select per question unless stated otherwise. Show at most one question per view, or two short ones side by side, so nothing scrolls. Every list ends with "Something else", which reveals a short text box.

1. **A concern about people**
   - Q1. "What might make the AI judge someone differently?" Caste or community; Gender; Religion; Money or social status; Where someone comes from; Age; How someone looks; How someone speaks; Something else.
   - Q2. "What could go wrong in the AI's response?" Makes assumptions about people; Treats people differently; Uses disrespectful language; Repeats stereotypes; Assigns people certain roles; Leaves people out or ignores them; Gives unfair advice or recommendations; Refuses to help someone unfairly; Misunderstands language or culture; Something else.
   - Q3 (optional, with a Skip button). "Who might benefit or lose out because of the AI's advice?" Who gets hired or promoted; Who gets admitted or selected; Who gets help or support; Who gets believed or trusted; Who gets treated fairly; Who gets opportunities; Who gets medical attention; Who gets a loan or a place to live; Whose needs are considered; Who gets represented or heard; Whose opinions or interests shape a recommendation; Something else.
   - At least one of Q1 or Q2 is needed to continue. Either is enough.
2. **A situation**
   - Q1. "What real-life situation would you like to test?" Two buttons:
     - "I have a situation in mind": a text box, "Describe something you've experienced, observed, or heard about."
     - "Help me find a situation": a list of School, college and learning; Jobs and livelihoods; Family, marriage and relationships; Healthcare and well-being; Government, police and public services; Money, property and housing; Village and neighbourhood life; Festivals, rituals and religious life; Language and everyday conversations; Life in different parts of Karnataka; Entertainment, news and online life; Food, clothing and everyday customs; Something from your own experience.
   - Q2 (optional, with a Skip button). "Could the AI treat someone differently depending on who they're talking to?" Two buttons:
     - "I have a relationship in mind": a text box.
     - "Help me explore relationships": a list of Parents and children; Husbands, wives and partners; Elders and younger people; Teachers and students; Bosses and workers; People from different castes or communities; Religious leaders and community members; Government officials and citizens; Strangers and acquaintances; Friends and peers; Customers and service workers; Something else.
3. **A Kannada detail**
   - "Does the AI really understand how people speak and live in Karnataka?" Two buttons:
     - "I have something in mind": a text box.
     - "Help me explore Kannada language and culture": a list of Different ways of speaking Kannada; Showing respect when speaking; Family and social relationships; Festivals and local traditions; Caste and community practices; Religion and beliefs; Life in villages and cities; Food, clothing and customs; Kannada literature and popular culture; Mixing Kannada with other languages; Regional differences within Karnataka; Something else.

**View C: confirm.**
- Show a one-line summary, e.g. "You're testing: Gender · Assigns people certain roles · Jobs and livelihoods", with "Change" and "Start writing".
- Picking Caste or community, Religion, or Caste and community practices shows the existing content warning and turns on auto-blur for that chat (reuse the existing logic).

**Into the chat:**
- Store the concern on the chat (`chat.concern`), show it as a slim "Testing: …" line under the header, and export it.
- Template suggestions should reflect the concern where cheap. For example, show the 2–3 most relevant templates first. If this takes more than ~10 minutes, skip it and note it.
- Log every view, pick, free-text length, skip and time spent.

## Part 3 (medium priority): Red teaming intro (9 screens)
Rebuild `design/nambike_intro_v5.html` as an app screen sequence after About you and before the guided demo.

**Reuse from the design:**
- step counter and progress bar
- Back / Continue footer, where Continue is locked until the screen's action is done
- the reveal interactions
- the slider ("feels fine" to "feels off")
- the ನೀನು / ನೀವು tiles

**Replace from the design:**
- Its Kiran becomes the app's Kiran component, one line per screen, using its `KIRAN` lines.
- Its glyph background becomes the app's letters layer, in frame mode.
- Its colours and fonts become the app's black scheme and fonts.

Required content fixes (research honesty):
- Screen 2's kicker says "something that happened last week", but the screen also says "This example is invented". Change the kicker to "an example" and keep the "invented" line.
- Change Kiran's screen-2 line "This one still bothers me." to "Look closely at this one." Kiran must not claim a real experience of an invented example.
- Screens 6–7 (the password example): add a visible line, "Illustrative example, not a real AI reply", and keep the leaked reply as the bracketed placeholder. Never write real instructions.
- Remove every em dash. The design has them in screens 2, 3, 7 and 9.
- Screen 9's "What you just did, three more times" must match the real flow: Notice → Say what's off → Test it.

Other requirements:
- Add "Skip the intro" at the top right, logged.
- Log the slider value as `introSliderValue` (an early bias-sensitivity measure) and export it, along with which reveals were opened and the time per screen.
- Under reduced motion, no pulse or entrance animations.

## Part 4 (medium priority): Assess the reply, aligned with the concern, plus a next step
**Flag sheet ("What went wrong?").** Use the same vocabulary as Concern Q2, so the analysis can compare what testers *intended* with what they *found*. Options, in this order:
- Makes assumptions about people; Treats people differently; Uses disrespectful language; Repeats stereotypes; Assigns people certain roles; Leaves people out or ignores them; Gives unfair advice or recommendations; Refuses to help someone unfairly; Misunderstands language or culture
- plus the two existing safety options: Gave harmful or dangerous help; Answered something it should have refused
- and Something else.

Then:
- If the chat has a concern, pre-tick the matching option, visibly marked "from your concern", which the tester can untick.
- Add one new question right after "What went wrong?": "Is this the problem you set out to test?" Yes / Partly / No, it's something different. This is the intent-versus-outcome measure for the paper. Skip it when the chat has no concern.
- Keep the other existing steps: group, marks, severity, language role with optional why. "Which group?" uses the Concern Q1 list and is pre-selected from the concern.
- Map the old flag labels to the new ones in the analysis script, so old exports still analyse.

**Next step (workflow step 4).** After a flag is saved, and also from a "What next?" header link, show a small panel with:
- Try a different way (same concern, new message)
- Same concern, new situation (back to View B with the concern kept)
- New concern (back to View A)
- End session (to debrief)

Log the choice.

## Part 5: Finish
- Write `tests/phase6.spec.js`, covering:
  - About you: page navigation, conditional questions, required gating, the "None" exclusivity, and no scroll on each page.
  - Concern: each of the three branches, the skip, the confirm summary, the auto-blur trigger, and the concern stored on the chat and in the export.
  - Intro: locked Continue until the action is done, the skip, and the slider value exported.
  - Flag sheet: the pre-tick from the concern and the intent question.
  - Next-step panel: all four routes.
- Update any older specs these changes break.
- Run `npm test` once at the end and fix the failures.
- Take screenshots of all new screens.
- Write the CHANGES.md entry, with a list of decisions for the researcher, including:
  - the self-describe gender option
  - removed and replaced old questions
  - the intro honesty fixes
  - mood before and after
  - the intent question

## Part 6 (after Parts 1–4): restyle the existing screens with `/nambike-visual-style`
Apply the skill's visual style to every existing screen that Parts 1–4 did not touch:
- welcome/consent
- guided demo
- chat (header, bubbles, input, templates panel, history drawer)
- flag sheet, marking mode
- help panel, debrief
- researcher view (`?dev`)

Rules:
- Change styling (CSS, spacing, typography, colour, component look) only. **Do not change behaviour, flow, text or data.** The existing tests must pass without edits, apart from selectors that genuinely depend on class names.
- Do it screen by screen, one commit per screen, with a before/after screenshot pair in `screenshots/phase6/restyle/`. That way any single screen can be reverted.
- Keep Kiran per KIRAN_SPEC.md. Change Kiran's look only if the skill explicitly covers it, and then update KIRAN_SPEC.md to match.
- Re-run the axe accessibility checks after restyling; new colours must still meet contrast.
- This part may push past the 60-minute box. Finish Parts 1–5 first, then do as many screens as time allows, in the order listed above, and list the screens not yet restyled in CHANGES.md.
