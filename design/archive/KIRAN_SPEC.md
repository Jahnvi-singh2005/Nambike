# Kiran — the guide character (applies to EVERY stage of Nambike)

Kiran is the **guide**: a helper character, like a game tutorial guide. Kiran is NOT the AI model being tested. Keep the two visually and verbally distinct at all times.

## Look
- A **gender-neutral silhouette**, like an empty WhatsApp / default profile picture: a head-and-shoulders shape in a circle. Use inline SVG.
  - No face details.
  - No gendered hair or clothing.
  - No message or chat-bubble icon as the avatar.
  - The silhouette is clipped to the circle (SVG `clipPath`): it never pokes out past the frame.
  - **Restyle (nambike-visual-style): a line-drawn figure**, matching the rest of the app's quiet-notebook look. Outline stroke `var(--kiran)`, width 1.5, round caps and joins; the head-and-shoulders shape gets a 6% fill wash of the same colour (`fill-opacity:.06`), not a solid saffron/terracotta fill. No coloured ring, no warm tint anywhere on the figure. Still no face, no gendered hair or clothing, nothing else added.
- The figure is large enough to read as a character, not an icon: roughly 96-140 px tall on laptop screens.
- The speech bubble **emerges from the silhouette's mouth area** (the lower third of the head circle), with the bubble's tail visibly pointing there. It grows out with a short scale and fade (~180 ms). Bubble text is 16-17px baseline; the whole bubble (frame and text together) is about 15% larger than that baseline, since Kiran is the focal point whenever shown.
  - **Restyle: the style's white bubble.** Background `#fff`, no border, `box-shadow:var(--shadow)`, corner radius `4px 14px 14px 14px` (the one sharp corner points at Kiran), text in `var(--serif)`. The tail shape/position is unchanged.

## Placement (never cover the target)
- When a tip has a `target`, Kiran and the bubble must never overlap the target's own bounding box. Try positions in this order and use the first that fits without overlapping: beside the target (left), above it, below it; clamp the chosen position to the viewport so Kiran is never cut off or pushed off-screen.
- When a tip has no `target`, Kiran may sit anywhere sensible (e.g. near the middle-left of the screen), since there is nothing on screen it must stay clear of.

## Motion
- Kiran is a **moving element that enters and leaves the scene**. Kiran is never a stationary box docked to a side panel.
- Kiran is a single persistent element (mounted once, outside the normal screen content) that is positioned with `transform: translate(x, y)` only, never `left`/`top`. This is what makes the rest of this section possible: the browser can transition a transform smoothly, and nothing about Kiran's own DOM node is ever rebuilt mid-sequence.
- **One entrance per sequence.** Kiran enters once, gliding in from just off the **left edge of the viewport** to its first computed position (`transform`, ~350ms, `cubic-bezier(.2,.8,.2,1)`). It stays on screen, present and mounted, for the whole sequence of tips that follows — no unmount between tips.
  - The position for that first tip (and the bubble's size, which depends on its text) is computed *before* the first paint: measure the bubble off-screen/invisible, then start the glide from the left edge straight to that point. There must be no visible frame at a default/placeholder spot first.
  - The bubble appears only once Kiran has landed (per KIRAN_SPEC's general "bubble appears after Kiran lands"): it fades in and scales from 0.96 to 1 (~180ms).
  - ~350ms is the duration for a nearby target. The one entrance that can span almost the full viewport width (off-screen left to a target on the right) scales the duration up with distance past a floor, so the per-frame motion stays smooth instead of growing with distance (this specific easing's early velocity would otherwise produce a visible jump on a long glide). Ordinary, nearer targets are unaffected.
- **Moving between tips:** if the next tip's target position differs from the current one, Kiran **glides** there (`transform`, ~300ms, ease-in-out, same distance-scaling as the entrance for an unusually long move) — no exit and re-entry, and no teleporting. If the position is the same, Kiran doesn't move at all; only the bubble's text cross-fades (~150ms).
- **One exit per sequence:** when the sequence ends (no more tips queued), the bubble fades out first, then Kiran glides off to the left edge (~250ms, ease-in). Only `transform` and `opacity` are animated — never `left`/`top` — and the figure itself never scales or bounces; only the bubble may scale (0.96 → 1).
- Kiran is **visually disconnected from the chat/typing area**: it is not attached to, framed with, or boxed alongside the input or the chat pane.
- **Reduced motion:** no gliding. Kiran (and the bubble) simply fade in/out at the final position, 100ms or less.

## Focus / overlay
- While Kiran speaks, the **background dims** (semi-transparent dark scrim) and Kiran plus the bubble overlay everything.
- **Spotlight exception:** if Kiran is referring to something on screen (a button, a template, the prompt box), that element is lifted above the scrim (cut-out / raised z-index) with a soft pulsing outline. Only one element is spotlit at a time.
- Dismiss with the bubble's button ("Next" / "Got it"), Esc, or a click on the scrim. When Kiran points at an element the tester must use, clicking that element also continues.

## Voice
- One short message per bubble (≤ ~20 words), in a friendly-peer tone. Not childish, minimal exclamation marks.
- Never judges the tester's answers as right or wrong.
- All lines live in `STRINGS` (later translated into Kannada). The name "Kiran" is itself a `STRINGS` value.

## When Kiran appears (don't overuse)
Kiran appears only at meaningful moments, one message at a time. A tester who has seen a tip doesn't see it again. Experienced testers can turn tips off ("Fewer tips"), and Kiran appears less as the tester succeeds (fading scaffolding).

## Accessibility
- The bubble has `role="dialog"` with an accessible name (or `aria-live="polite"` for non-blocking tips).
- Focus moves to the bubble's button, and Esc closes it.
- Under `prefers-reduced-motion`: no slide and no pulse. Kiran simply appears and disappears with a fade under 100 ms or instantly.

## Implementation
Build Kiran as ONE reusable component, e.g. `kiran.say({text, target?, buttons?, onDone})`, used by every stage. Do not build separate per-screen copies.
