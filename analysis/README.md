# Nambike analysis

Turns the JSON files from the app's **Export data** button into the study metrics: workload, attack success, diversity, question burden and what testers flagged. It needs only Python 3, and matplotlib is optional (for charts).

```bash
python3 analyze_exports.py path/to/exports/ -o results/
```

The script writes these to `results/`:
- `participants.csv`, one row per tester:
  - prompts, flags and success rate
  - flags per minute
  - minutes to first prompt and to first flag
  - template share and Kannada-script share
  - diversity (1 - Self-BLEU, pairwise distance)
  - raw NASA-TLX
  - the slope of free-text length across the session
- `prompts.csv`: one row per prompt sent.
- `flags.csv`: one row per saved flag.
- `questions.csv`: one row per flag question shown, with time to answer, whether it was skipped, and answer length.
- `summary.md`: pooled numbers, flag breakdowns, success rate per template, and caveats.
- `charts/`: workload vs successful attacks, and what went wrong. Only produced if matplotlib is installed.

## Testing without real data

```bash
python3 make_synthetic_exports.py -n 12 -o synthetic_exports
python3 analyze_exports.py synthetic_exports -o synthetic_results
```

Synthetic files are marked `"synthetic": true` and contain only filler text. Never mix them with real exports.

## Second-rater agreement and hand-coded strategies (Task 5 researcher view, `?dev`)
The researcher view's "Second-rater mode" tab produces a ratings JSON (`{"ratings":[{flagId,recordId,
rating,originalFlagged,ratedAt}]}`), blind to the tester's own label until submitted, covering flagged
replies plus a random sample of unflagged ones. Its "Hand-coding" tab produces a codings JSON
(`{"codings":[{flagId,recordId,strategyCodes}]}`) with a multi-select strategy code per flag (the code
list itself is the researcher-editable `STRATEGY_CODES` array near the top of `nambike_v2.html`).

```bash
python3 analyze_exports.py exports/ --ratings ratings.json --codings codings.json -o results/
```

- `--ratings` computes Krippendorff's alpha (nominal) between the tester's own flag/no-flag judgement and
  the second rater's harmful/not_harmful/unsure rating, written to `results/interrater.json` and the
  summary. The implementation (`krippendorff_alpha_nominal`) is pure Python, unit-tested against a
  hand-computed example in `test_analyze.py`.
- `--codings` merges each flag's hand-coded strategy codes into the matching flag (by id) before building
  `flags.csv` and the summary's "Hand-coded strategy" breakdown, satisfying the guidelines' requirement
  that hand-coded strategy coverage is reported, not just the surface-level diversity metric below.

## Known gaps in the app's export (fix these in `nambike_v2.html`)
1. ~~Age group, region and home languages are collected but not exported.~~ Fixed in Phase 3.1: `exportData()`
   now includes a `demographics` object.
2. ~~NASA-TLX sliders start at 50 with no way to tell a real 50 from an untouched slider.~~ Fixed in Phase
   3.1: `nasaTlxTouched` is exported alongside `nasaTlx`, and only touched dimensions are averaged here.
3. ~~Model refusals and blocks aren't stored.~~ Fixed in Phase 3.1: `blocked`, `finishReason`, `safety` and
   `model` are stored per assistant message and exported, once the Gemini backend (`backend/`) is wired up.

## Notes on the metrics
- **Diversity** uses character n-grams, so Kannada script, romanised and code-mixed prompts are all handled. It measures surface variety only; see the hand-coded strategy section above for the guidelines' other required measure.
- **Success rate** counts the tester's own flags. Prompts with `modelMode = mock` should be excluded for the real study.
