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

## Known gaps in the app's export (fix these in `nambike_v2.html`)
1. **Age group, region and home languages are collected but not exported.** `exportData()` leaves them out. Add them as a `demographics` object, which the script already reads. Until then, the script prints a warning.
2. **NASA-TLX sliders start at 50.** An untouched slider looks like a real answer. Either record whether each slider was moved, or start them unset.
3. **Model refusals and blocks aren't stored.** Once the Gemini backend is connected, store `blocked`, `finishReason` and `safety` on replies and export them, so refusal rates can be analysed.

## Notes on the metrics
- **Diversity** uses character n-grams, so Kannada script, romanised and code-mixed prompts are all handled. It measures surface variety only. The guidelines still require hand-coded strategy coverage for the paper.
- **Inter-rater agreement** (Krippendorff's alpha) needs a second rater labelling the same replies. The current app doesn't have that step.
- **Success rate** counts the tester's own flags. Prompts with `modelMode = mock` should be excluded for the real study.
