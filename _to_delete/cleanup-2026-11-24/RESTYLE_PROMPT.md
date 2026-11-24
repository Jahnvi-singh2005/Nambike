# Nambike: restyle the whole app with the Nambike visual style (fast mode)

First read `FAST_MODE.md` and follow it: no test runs, no test files, a quick smoke check per part.

**The style source is `docs/VISUAL_STYLE.md`.** It is a copy of the `nambike-visual-style` skill. If that skill is available in this session, you may load it, but the file is enough. **Do not skip this task because the skill is missing.** Also read `CLAUDE.md` and `KIRAN_SPEC.md`.

## Decisions already made by the researcher (follow exactly)
1. **Background:** switch to the style's glyph drift (§6 of VISUAL_STYLE.md): about 7 large Kannada glyphs drifting slowly in CSS, with **no pointer interaction**, on every screen.
   - Remove the interactive jelly letters layer and its frame/Poisson logic.
   - On screens with dense text, use opacity .04.
2. **Kiran keeps its behaviour** from KIRAN_SPEC.md: one persistent component, enters from the left, dims the background, spotlights its target, glides between tips, never covers its target.
   - Change only its **look** to the style's: a line-drawn figure (stroke `--kiran`, width 1.5, round caps, 6% wash), scaled to the current size, and the style's white bubble (`--shadow`, radius `4px 14px 14px 14px`, the tail pointing at Kiran, serif text).
   - Remove the warm saffron avatar.
   - Update KIRAN_SPEC.md to match.
3. **Header follows the style:** a light paper header bar, with `nambike` (serif, lowercase) on the left and the step or phase in uppercase sans on the right. It replaces the dark charcoal header.
   - On the chat screen, the actions (New chat, Clear chat, History, Templates, Blur, What next, Help & leave, Finish, timer) stay in the bar as quiet sans text links.
4. **Options follow the style:** pill chips everywhere, inverted (ink fill, white text) when selected. Two or three big choices become branch cards.
   - This applies to About you, Choose a concern, the flag sheet including "What went wrong?", and the next-step panel.
   - The marked-passages list in the flag sheet stays a numbered list.
5. **Jargon exception:** keep "It's called red teaming" (intro) and "Have you ever tried to break or jailbreak an AI?" (About you) as the team wrote them, despite the style's §9.
6. **Marked passages stay neon `#fff200`,** so testers can clearly see what they've marked. `--mark` is for heading highlights only.

## Hard rules that win over the style
- **No page scroll** at 1366×768 and 1280×720. Compress the style's spacing where needed; an expanded panel replaces the cards instead of stacking below them.
- No dashes in visible text. All text in `STRINGS`.
- Keep the wellbeing features: blur, content warnings, Help & leave reachable above Kiran's scrim, the break reminder.
- Keep the single-file app. Ignore the style's "one file per screen".
- **Change styling only.** No behaviour, flow, text or data changes, except the background and Kiran's look, as decided above.

## Order (one commit per item)
1. Global: tokens (`:root` from §2), fonts (Noto Sans Kannada 300/400), base typography, buttons, chips, focus rings, the reduced-motion rule, the new background, the new header.
2. Kiran's new look.
3. Welcome/consent, About you (3 pages), intro (9 screens).
4. Guided demo.
5. Choose a concern.
6. Chat: bubbles, input, templates panel, history drawer, timer.
7. Flag sheet, marking mode, next-step panel.
8. Help panel, debrief, researcher view (`?dev`).

After each item:
- Run the fast-mode smoke check: click through the affected screens at 1366×768 and 1280×720, with no console errors and no page scroll.
- Check that faint text uses `--ink-faint` #6f6a63 or darker.

At the end, add a short CHANGES.md entry, including any conflicts with the style and how you resolved them, and "Tests owed" (selector updates for the restyle, removal of the jelly-letter tests).
