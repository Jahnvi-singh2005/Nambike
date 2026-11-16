# Kiran — the guide character (applies to EVERY stage of Nambike)

Kiran is the **guide**: a helper character, like a game tutorial guide. Kiran is NOT the AI model being tested. Keep the two visually and verbally distinct at all times.

## Look
- A **gender-neutral silhouette**, like an empty WhatsApp / default profile picture: a head-and-shoulders shape in a circle. Use inline SVG.
  - No face details.
  - No gendered hair or clothing.
  - No message or chat-bubble icon as the avatar.
  - The silhouette is clipped to the circle (SVG `clipPath`): it never pokes out past the frame.
  - Warmth: the circle's background is a soft saffron or terracotta tint (not neutral grey), the silhouette shape itself is a slightly warmer tone than the background, and the frame may carry a thin coloured ring. Still no face, no gendered hair or clothing, nothing else added.
- The figure is large enough to read as a character, not an icon: roughly 96-140 px tall on laptop screens.
- The speech bubble **emerges from the silhouette's mouth area** (the lower third of the head circle), with the bubble's tail visibly pointing there. It grows out with a short scale and fade (~180 ms). Bubble text is 16-17px baseline; the whole bubble (frame and text together) is about 15% larger than that baseline, since Kiran is the focal point whenever shown.

## Placement (never cover the target)
- When a tip has a `target`, Kiran and the bubble must never overlap the target's own bounding box. Try positions in this order and use the first that fits without overlapping: beside the target (left), above it, below it; clamp the chosen position to the viewport so Kiran is never cut off or pushed off-screen.
- When a tip has no `target`, Kiran may sit anywhere sensible (e.g. near the middle-left of the screen), since there is nothing on screen it must stay clear of.

## Motion
- Kiran is a **moving element that enters and leaves the scene**. Kiran is never a stationary box docked to a side panel.
- **Enter:** slides in quickly from the **left edge** (~250–300 ms, ease-out). The bubble appears after Kiran lands.
- **Leave:** the bubble collapses first, then Kiran slides out quickly to the **left** (~200–250 ms, ease-in).
- Kiran is **visually disconnected from the chat/typing area**: it is not attached to, framed with, or boxed alongside the input or the chat pane.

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
