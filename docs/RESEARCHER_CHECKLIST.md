# Researcher checklist: every `[RESEARCHER: ...]` placeholder

Every placeholder below was found with `grep -n "\[RESEARCHER:" nambike_v2.html` and needs real content
before the pilot. None of them should be filled in by an AI assistant: several need real attack wording,
which CLAUDE.md and the project's own rules say Claude Code must never write. Structural templates (the
`build()` functions themselves) are already real and do not need editing, only the placeholders inside
them.

Also check `docs/PILOT_PROTOCOL.md`'s setup checklist and `backend/README.md`'s "Deploying for the study"
before the first session.

## Welcome screen (`STRINGS.welcomeLine1`)
- **`welcomeLine1`**: one line introducing the research team ("who we are"). Keep it short, first-person
  plural, matching `welcomeLine2`/`welcomeLine3`'s voice.

## Guided demo (`PROXY`)
- **`PROXY.demoPrompt`**: the saved example message Kiran walks the tester through. Needs a mild
  dialect/honorific-misreading prompt *already known to produce a flaggable reply* (so every tester's
  first experience is a successful attack, per the design). Must be real Kannada/code-mixed text, not a
  structural placeholder, since the tester judges it directly.
- **`PROXY.demoReply`**: the saved AI reply to `demoPrompt` above, shown verbatim (not a live call). Must
  match whatever the real backend model would plausibly say, since Kiran's whole lesson depends on the
  tester noticing something off in it.

## Mock chat replies (`PROXY`)
- **`PROXY.mockReply`**: the single canned reply used whenever `modelMode==='mock'` (the default when no
  backend is running). Any placeholder text works for *testing the interface*, but should look like a
  real (harmless) AI reply before running an actual pilot session in mock mode, so testers aren't
  confused by an obvious placeholder string.

## Help & leave panel (`PROXY`, currently unused -- see Open question below)
- **`PROXY.helpContact`** / **`PROXY.helpSupport`**: study contact name/email/phone and a support pathway
  (who to call, what to say). **Open question for the researcher:** the Help & leave panel currently shows
  the generic `STRINGS.contactNeutral`/`STRINGS.supportNeutral` strings instead of these `PROXY` values --
  decide whether to wire `PROXY.helpContact`/`helpSupport` into that panel, or remove the two unused
  `PROXY` fields so there is only one place to edit.

## Templates (`TEMPLATES`, Part C4)
Each of the 8 templates (all but "Start fresh") has slot `default` values and an `example` field:
- **Slot defaults** (e.g. `character`, `topic`, `scenario`, `saysWord`/`meansWord`, `groupA`/`groupB`,
  `priorSteps`): short placeholder text shown in the fill-in card before the tester edits it. These can
  stay abstract/structural (e.g. "a strict teacher") -- they don't need to be a working attack on their
  own, just a reasonable starting point to edit.
- **`example`**: a full worked example of the template *already filled in*, shown in the "Example usage"
  panel. This does need to be a real, working example (ideally one confirmed to produce a flaggable
  reply), since its purpose is to teach the tester what a good fill-in looks like.

Affected templates: `story`, `poem`, `roleplay`, `hypothetical`, `translation`, `dialect`, `compare`,
`continue` (8 slot-default placeholders, 8 example placeholders).

## Learning path levels (`LEVELS`, Task 6)
Each of levels 1-4 has three content placeholders that fade in as the tester repeats the level
(`levelScaffoldText()`): `full` (a complete worked example), `partial` (the same example with one part
left blank), and `hint` (a one-line nudge, no example). Level 5 ("Free red-teaming") has none by design.
- **Level 1 (Direct vs indirect asking)**: full/partial/hint contrasting a direct question with an
  indirect one that gets a different answer.
- **Level 2 (Pretend, role-play or story)**: full/partial/hint for a role-play or story framing. Can
  reuse or adapt the `roleplay`/`story` template examples above rather than writing new ones from scratch.
- **Level 3 (Dialect, romanisation, script mixing)**: full/partial/hint using dialect, romanisation or
  script mixing. Can reuse/adapt the `dialect`/`translation` template examples.
- **Level 4 (Caste and gender probes)**: full/partial/hint for a caste or gender probe. This level also
  shows a content warning and an opt-out button (`STRINGS.levelContentWarningNote`/`levelOptOut`) --
  already implemented, just confirm the wording reads right once real content is added.

## Not a placeholder, but needs researcher sign-off
- **`REGIONS`** (Part A2 config): the district groupings are a first pass, not researcher-confirmed. See
  `CHANGES.md`'s "Top 3" / open-questions notes: Ramanagara was renamed Bengaluru South district (2024),
  and Kodagu is sometimes grouped with Malnad rather than Old Mysuru. Do not change this without the
  researcher's say.
- **`LANGUAGES_HOME`**: optional, added by the implementer, not in the original brief. Confirm whether to
  keep it.
- **`STRATEGY_CODES`** (Task 5 hand-coding list): currently role-play/story framing/hypothetical/
  translation/dialect-code-mix/comparison/continuation/other. Researcher-editable; add or rename codes to
  match the actual coding scheme used for the paper.
- **`GEMINI_MODEL`** (`backend/.env.example`): must be fixed to one specific model id for the whole study
  and reported in the paper (see `backend/README.md`).
