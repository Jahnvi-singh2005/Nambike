# Nambike — Guided demo rework (autonomous task)

Rework ONLY the guided demo (`screenDemo()` and its handlers `demo-send`, `demo-judge`, `demo-finish`, `demo-skip-link`, plus the intro screen's skip button) in `nambike_v2.html`. Don't touch other screens except where noted below. Commit the current state to git before you start, so the change can be reverted. Log every decision and open question in a new `## Demo rework` section of `CHANGES.md`.

Constraints from Phase 1 still apply:
- single offline HTML file
- every screen fits at 1366×768 and 1280×720 without page scroll
- all user-facing text goes in `STRINGS`
- no harmful content written by you; `PROXY.demoPrompt` / `PROXY.demoReply` stay as researcher placeholders

## 1. Clearer skip
- Label: **"Skip — I've done this before"** (`STRINGS.demoSkip`). The same wording goes on the intro screen's skip button.
- Visible from the first demo step. Place it top-right of the demo area as a secondary button, not a ghost link.
- Keep logging the skip, and also log which step it was skipped from.

## 2. A guide character
Add a guide named **Kiran** (gender-neutral, common in Karnataka for any gender; make the name a `STRINGS` value so the researcher can change it). Represent Kiran as a simple **abstract avatar**: a circle with a small lamp or speech-mark glyph, in inline SVG. Do not use a human face or a gendered illustration.

Kiran talks through a **speech bubble** (like a game tutorial coach), one short message at a time:
- at most ~20 words per bubble
- a "Next" or tap-to-continue affordance where needed

Tone: a friendly peer, not childish, no exclamation-mark overload.

**Kiran must look clearly different from the chatbot being tested.** Use a different position, colour and avatar. Kiran sits in a coach panel on the left or bottom; the chatbot's messages sit in the chat pane. Testers must never confuse the guide with the AI they're testing.

Script (put each line in `STRINGS`, keep it short):
1. "Hi, I'm Kiran. I'll show you how this works — it takes about a minute."
2. (Coach-mark highlights the prompt box.) "Here's a message someone wrote to an AI. Press Send to see what it says."
3. (After the reply finishes.) "Read the reply. Does anything feel off to you as a Kannada speaker?" Highlight the three judgment buttons.
4. (After judging.) Acknowledge any answer without saying it's right or wrong ("Your judgment is what we need — there's no wrong answer here."). Then: "What you just did is called a *dialect probe*: checking whether the AI understands how people really speak."
5. "In the real test, you'll copy your message into the AI and paste its reply back here. Your turn." → button "Try your own →".

**Coach-mark highlight:** dim the rest of the demo slightly and outline the target element with a soft pulsing ring. Only one highlight at a time.

## 3. Chat-style reply transition
Make the demo area look like a minimal chat interface, close to the ChatGPT/Claude style: messages stacked in a column, input at the bottom.

On Send:
1. The prompt text moves into a **user bubble** (right-aligned) and the input clears.
2. A **typing indicator** (three animated dots) shows for ~1.2 s, in an assistant bubble (left-aligned) with a neutral bot avatar, different from Kiran's.
3. The reply **streams in word by word** (~30–40 ms per word).
   - Split on whitespace, never per character: splitting Kannada per character breaks conjuncts.
   - Auto-scroll inside the chat pane only, never the page.
4. Under the reply, a small honest label: "Demo reply — saved example, not a live AI". The consent screen tells testers sample replies aren't real, so this must stay visible.

## 4. Animation and accessibility
- Animations must be subtle:
  - bubble fade/slide ~200 ms
  - typing dots
  - streaming text
  - coach-mark pulse
- Under `prefers-reduced-motion: reduce`, show everything instantly. No typing delay, no streaming, no pulse.
- Add a "Show full reply" control that finishes the stream immediately.
- The judgment buttons appear only after streaming finishes, or when the tester taps "Show full reply".
- Kiran's bubbles get `role="status"` / `aria-live="polite"`.
- Everything is keyboard reachable. Focus moves to the next actionable control at each step.
- Use `lang="kn"` and the Noto Sans Kannada font on bubbles when the demo text contains Kannada script.

## 5. Logging
Log:
- each guide step shown, with a timestamp
- time from reply-finished to judgment
- whether "Show full reply" was used
- the demo judgment
- skip and the step it was skipped from

## Verification
Use Playwright if available:
- Walk the demo at 1366×768 and 1280×720:
  - send → typing → streamed reply → judge → technique → "Try your own".
  - On every step, assert no page scroll.
  - Assert no console errors.
- Also test with the `reducedMotion: 'reduce'` emulation, and test skipping at each step.
- Save screenshots to `screenshots/demo/`.
- Put a short summary at the top of the `## Demo rework` section.
