---
name: "nambike-visual-style"
description: "Use when building or restyling any Nambike screen so it matches the warm-paper, serif, Kiran-guided look of the concern-choice page: tokens, type, components, motion."
---

# Nambike visual style

The reference screen is `nambike_concern_choice_v1.html` (Phase D · Guided probe · Step 1). Every Nambike screen should look like a page from the same quiet notebook. This skill covers the **look**. For flow, wording and question design for novice native-speaker testers, also follow `novice-redteaming-interface-design` if it's available.

## 1. The feel in one paragraph

Warm off-white paper, near-black ink, and a serif voice. It should feel like an editorial notebook, not a SaaS dashboard. There's a lot of empty space, one question per screen, and one highlighted word. Kannada letters drift faintly in the background like a watermark. A small line-drawn guide, **Kiran**, speaks first in a speech bubble. Colour is almost absent: the only accent is a soft highlighter yellow. Motion is slow and small (6–8px rises, fades of about 0.4–0.6s). Nothing should flash, bounce or shout.

## 2. Design tokens (copy verbatim)

```css
:root{
  --bg:#f6f2ea;        /* page: warm paper */
  --paper:#fdfbf6;     /* cards, panels */
  --bubble:#fff;       /* speech bubble, inputs, chips, active card */
  --ink:#1a1a1a;       /* headings, primary button, selected chip */
  --ink-soft:#4a4a4a;  /* body copy */
  --ink-faint:#6f6a63; /* labels, hints, meta (darkened from #8a8580 to pass AA 4.5:1 on --bg) */
  --line:#d8d0c0;      /* card/input borders */
  --line-soft:#e8e2d2; /* dashed dividers */
  --mark:#f3e4a8;      /* highlighter accent, the only colour */
  --kiran:#2a2a2a;     /* guide illustration stroke */
  --shadow:0 1px 2px rgba(0,0,0,.04),0 8px 24px rgba(0,0,0,.06);
  --ease:cubic-bezier(.2,.8,.2,1);
  --serif:ui-serif,Georgia,Cambria,"Times New Roman",serif;
  --sans:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;
  --kn:"Noto Sans Kannada","Tunga",sans-serif;
}
```

Colour rules:
- Don't add brand colours, gradients or coloured buttons. Selection is shown by **inverting** the element (ink background, white text), never by tinting it.
- `--mark` is used only as the highlighter under **one** word per heading, and sparingly as a background for important inline text.
- If you need an error or warning state, use ink plus a word ("Needs a little more"). If colour is unavoidable, use a muted terracotta `#a4553a` for text only.

## 3. Typography

There are two families with strict roles:

| Role | Family | Size / weight | Notes |
|---|---|---|---|
| Page question (h1) | serif | 32px / 500, lh 1.3, ls -.01em | 26px under 720px |
| Panel title (h2) | serif | 24px / 500, ls -.01em | |
| Card title (h3) | serif | 22px / 500, ls -.01em | |
| Body / sub | serif | 15px, `--ink-soft` or `--ink-faint` | lh 1.55, max-width ~580px |
| Card body | serif | 14px, lh 1.5 | |
| Section label / eyebrow | **sans** | 12px, UPPERCASE, ls .1em, `--ink-faint` | |
| Header bar | sans for step, serif for brand | 13px, UPPERCASE, ls .08em, opacity .7 | brand lowercase `nambike`, weight 600 |
| Chips, buttons, hints, meta | **sans** | 13–14px, ls .02em | |

- **Serif carries the voice:** questions, explanations, anything Kiran or the person "says". **Sans carries the machinery:** labels, chips, buttons, step counters.
- Use weight 500 for headings, not bold. Keep everything antialiased (`-webkit-font-smoothing:antialiased`).
- Use the **highlighter `<em>`** for the single key word in each h1:
  ```css
  .question em{font-style:italic;background:linear-gradient(transparent 62%,var(--mark) 62%,var(--mark) 92%,transparent 92%);padding:0 2px}
  ```
- Kannada text in content (not the background) uses `var(--kn)`. Load Noto Sans Kannada (weights 300 and 400) with `<link>` so it doesn't fall back to whatever the system has. Give Kannada text about 1.1× the size of the Latin text beside it, and line-height 1.7.

## 4. Layout

- Wrap the page in a single centred column: `.wrap{max-width:860px;margin:0 auto;padding:48px 32px 120px}`. On mobile (≤720px) use `32px 20px 100px`.
- The vertical rhythm is generous: header has 56px below it, Kiran row 40px, sub-copy 40px, card grid 48px, panels 28px.
- Every screen follows this order: **header → Kiran bubble → question (h1) → sub → choices → expanded panel → footer action → hint**.
- Card grids use `repeat(3,1fr)` with an 18px gap, collapsing to one column at 720px. Use at most 3 cards side by side. If you have more than 3 options, they become chips.
- Corner radii: cards and panels 14px, footer bar 12px, inputs 10px, bubble `4px 14px 14px 14px` (the sharp corner points at Kiran), chips and buttons 999px.

## 5. Components

Reuse these exactly. Their CSS is in the reference file.

- **Header bar.** `nambike` on the left. `Phase X · Name · Step n of N` on the right in sans.
- **Kiran + bubble.** A 52px line-drawn figure (circle head r8, shoulder curve, stroke 1.5, round caps, 6% fill wash) with a white bubble. The bubble has a rotated-square tail, `--shadow`, and enters with `bubble-in` (.6s, 6px rise). Kiran speaks in one or two short, warm, second-person sentences, with no exclamation marks.
- **Branch card** (`button.branch`, role=radio). Contains a 40px line icon, serif h3, a 14px description, and a sans "Start here →" pinned to the bottom (`margin-top:auto`). Min-height is 240px. On hover: ink border, −3px lift, shadow, arrow nudges 4px. When active: ink border and white background.
- **Panel.** A paper card that is hidden until a branch is picked, then enters with `panel-in` (.5s, 8px rise) and scrolls into view. Inside: h2, a faint sub line, and `.panel-section` blocks, each with a sans uppercase `.label` and a `.chips` row.
- **Chip.** A white pill (8px 14px, 1px `--line` border, sans 14px, `--ink-soft`). On hover it gets an ink border and ink text. When selected it is filled with ink and has white text.
- **Own-words input.** Sits below a dashed `--line-soft` divider, under a label like "Or describe … of your own". It's a white textarea (min-height 72px, radius 10px) whose border turns ink on focus, with no glow. Always offer it alongside chips.
- **Footer action.** A paper bar reading "You have picked: **summary**" with a pill `.btn` (ink background, white text, sans 14px, "Continue →"). It's hidden until there's a real pick, then fades in. On mobile it stacks, with the button aligned right.
- **Hint.** Centred sans 13px faint text, framed by two 20px rules, in lowercase with `·` separators, e.g. `one idea at a time · you can change your mind`.
- **Icons.** Inline SVG only: 1.5 stroke, round caps and joins, `stroke="var(--ink)"`, no fills except tiny dots. Draw simple geometric metaphors (window, circle-with-mark, wavy lines). Don't use icon fonts, emoji or colour.

## 6. Background glyph drift

Use a fixed, `aria-hidden` layer of about 7 large Kannada glyphs (56–96px, weight 300, opacity .07 on the container). Each glyph drifts ±25px and ±2° over 60–90s, with staggered negative delays so they don't move in sync. Put it on **every** screen, but never behind dense text such as review tables. On those screens, lower the opacity to .04.

## 7. Motion

- Allowed motion: fade in, rise 6–8px, lift −1 to −3px on hover, arrow translate 4px. Durations are .2s for chips and buttons, .3s for cards, .4–.6s for entrances. Use `var(--ease)` for interactive transitions and ease-out for entrances.
- Always include:
  ```css
  @media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
  ```

## 8. Accessibility and implementation rules

These fix gaps in v1, so apply them going forward:
- Every `<button>` gets `type="button"`. Chips get `aria-pressed`. Card groups use `role="radiogroup"` with arrow-key navigation.
- Focus rings are `outline:2px solid var(--ink)` with a 2–3px offset. Never remove them.
- Use `--ink-faint` at #6f6a63 or darker for any text under 18px. The original #8a8580 only reaches about 3.3:1 on `--bg`.
- Don't use `alert()`, `confirm()` or browser dialogs. Show next steps inline, or move to the next step.
- The `lang` attribute is `en` for the page and `kn` on Kannada spans.
- Keep one self-contained file per screen (markup, styles and script). Store state in a plain object and render from it.

## 9. Voice of on-screen copy

- Use plain, warm, second-person language. Write for a native Kannada speaker who is not an AI expert: no jargon such as "red-team", "adversarial" or "jailbreak" on screen.
- Reassure the person about choice: "There is no right choice." "You can change your mind."
- Headings are short questions with one highlighted word. Card descriptions are one sentence plus concrete examples after a dash.
- Avoid exclamation marks, ALL-CAPS words in prose, and emoji.

## 10. Building a new screen: checklist

1. Start from the skeleton below, with the tokens, header, glyphs and Kiran already in place.
2. Write Kiran's line, the h1 (with one `<em>`), and the sub.
3. Choose the choice pattern: 2–3 big options → branch cards; more → chips grouped under labels; open → textarea. Always include an own-words path.
4. Add the footer action, hidden until a valid pick exists, with a summary echoing the pick.
5. Add the hint line.
6. Check the screen at 375px and 1280px, with keyboard only, and with reduced motion. Confirm contrast on every faint text.

### Skeleton

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Nambike — SCREEN</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Kannada:wght@300;400&display=swap">
<style>/* tokens §2 + base + components from reference file + reduced-motion §7 */</style></head>
<body>
<div class="glyphs" aria-hidden="true"><span>ಕ</span><span>ನ</span><span>ಡ</span><span>ಬಿ</span><span>ಕೆ</span><span>ಂ</span><span>ಾ</span></div>
<div class="wrap">
  <header class="header"><div class="brand">nambike</div><div class="step">Phase D · Guided probe · Step 2 of 4</div></header>
  <div class="kiran-row"><div class="kiran" aria-hidden="true"><!-- Kiran SVG --></div><div class="bubble">KIRAN LINE</div></div>
  <h1 class="question">QUESTION with one <em>word</em>?</h1>
  <p class="sub">Reassuring sub-line.</p>
  <!-- choices: .branches / .panel > .panel-section > .chips / .own-input -->
  <div class="footer-action" id="footer-action"><div class="summary">You have picked: <strong id="pick-summary">—</strong></div><button type="button" class="btn">Continue →</button></div>
  <div class="hint">one idea at a time · you can change your mind</div>
</div>
<script>/* state object → render */</script>
</body></html>
```