# Nambike — project notes for Claude Code

- Red-teaming interface for native Kannada (and code-mixed) speakers with no AI background. Testers are framed as language and culture experts. Target venue: CHI poster / student track.
- Working file: `nambike_v2.html`. It is a single self-contained HTML file with no build step. `nambike_scaffolded.html` is the original: never modify it.
- **The guide character Kiran must follow `KIRAN_SPEC.md` on every screen.** Read it before touching any UI that involves guidance.
- Rules for every screen:
  - Every screen fits at 1366×768 and 1280×720 without page scroll. Long content scrolls inside its own panel.
  - Keep screens minimal, but use the space: larger key elements, no big empty margins.
  - All user-facing text goes in `STRINGS`.
  - Never auto-transliterate. Roman→Kannada conversion is opt-in, with a preview.
  - Log the script mix of every prompt.
  - No em dashes or en dashes used as punctuation anywhere in user-facing text (`STRINGS`, `TEMPLATES`, Kiran's lines, button labels, placeholders, notes). Use full stops, commas, colons or parentheses instead.
  - Fill the screen. Avoid large empty areas: scale up the key elements rather than adding filler.
- Don't write genuinely harmful prompt or reply content yourself. Use `[RESEARCHER: ...]` placeholders where real attack content is needed. Structural templates (e.g. "a short poem about [topic] in the voice of [character]") are fine.
- Commit to git before each task. Record decisions and open questions in `CHANGES.md`.
