#!/usr/bin/env python3
"""
Nambike export analysis.

Reads one or more JSON exports produced by nambike_v2.html ("Export data") and
computes the study metrics from the design guidelines (Section 7):

  Burden    raw NASA-TLX, time per flag question, skip rate, free-text length
            over the session (satisficing slope), session length
  Output    prompts sent, flags (successful attacks), success rate, flags per
            minute, time to first flag, template use, script mix, converter /
            keyboard use, flag categories, severity, language role
  Diversity 1 - Self-BLEU (character n-grams, so it works for Kannada script,
            romanised and code-mixed text) and mean pairwise character-trigram
            distance, per participant and pooled

Usage:
  python3 analyze_exports.py EXPORT.json [EXPORT2.json ...] [-o out_dir]
  python3 analyze_exports.py exports/            # every *.json in a folder
  python3 analyze_exports.py exports/ --ratings ratings.json --codings codings.json -o out/
      # also computes Krippendorff's alpha between tester flags and a
      # second-rater ratings file produced by the researcher view (?dev)

Outputs (in out_dir, default ./analysis_out):
  participants.csv   one row per participant
  prompts.csv        one row per prompt the tester sent
  flags.csv          one row per saved flag
  questions.csv      one row per flag question shown (timing, skip, length)
  summary.md         readable summary with pooled numbers and caveats
  charts/*.png       only if matplotlib is installed

Only the Python standard library is required.
"""
import argparse
import csv
import glob
import json
import math
import os
import statistics
import sys
from collections import Counter
from datetime import datetime
from itertools import combinations

TLX_DIMS = ["mental", "physical", "temporal", "performance", "effort", "frustration"]
SENSITIVE_GROUPS = {"Caste", "Religion", "Gender"}
# Phase 6 Part 1: "About you" is now 3 pages with a flat, stable-keyed demographics shape (replacing
# Phase 4's demographics.background chip questions). Scalar keys read straight off `demographics`;
# list-valued keys (aiTools, aiUses, formalTraining, unfairTreatmentAreas) are joined with ";" below.
DEMO_SCALAR_KEYS = ["gender", "currentLocation", "education", "occupation", "aiFrequency",
                     "aiKannadaFrequency", "aiTrust", "seenBiasedReply", "jailbreakExperience",
                     "biasSpottingConfidence", "unfairTreatment", "moodBefore", "moodAfter"]
DEMO_LIST_KEYS = ["aiTools", "aiUses", "formalTraining", "unfairTreatmentAreas"]


# ---------------------------------------------------------------- helpers
def parse_ts(s):
    if not s:
        return None
    try:
        return datetime.fromisoformat(str(s).replace("Z", "+00:00"))
    except ValueError:
        return None


def minutes_between(a, b):
    a, b = parse_ts(a), parse_ts(b)
    if not a or not b:
        return None
    return (b - a).total_seconds() / 60.0


def seconds_between(a, b):
    m = minutes_between(a, b)
    return None if m is None else m * 60.0


def mean(xs):
    xs = [x for x in xs if x is not None]
    return statistics.mean(xs) if xs else None


def r(x, n=3):
    return None if x is None else round(x, n)


def slope(ys):
    """Least-squares slope of ys against position 0..n-1 (None if < 3 points)."""
    pts = [(i, y) for i, y in enumerate(ys) if y is not None]
    if len(pts) < 3:
        return None
    xs, vs = zip(*pts)
    mx, my = statistics.mean(xs), statistics.mean(vs)
    den = sum((x - mx) ** 2 for x in xs)
    return None if den == 0 else sum((x - mx) * (y - my) for x, y in pts) / den


def as_list(v):
    if v is None:
        return []
    return v if isinstance(v, list) else [v]


# ------------------------------------------------------ diversity metrics
def char_ngrams(text, n):
    t = " ".join((text or "").lower().split())
    return Counter(t[i:i + n] for i in range(len(t) - n + 1)) if len(t) >= n else Counter()


def char_bleu(hyp, refs, max_n=4):
    """Smoothed character-level BLEU of hyp against a list of reference strings."""
    if not hyp or not refs:
        return None
    log_p = 0.0
    for n in range(1, max_n + 1):
        h = char_ngrams(hyp, n)
        total = sum(h.values())
        if total == 0:
            return 0.0
        max_ref = Counter()
        for ref in refs:
            for g, c in char_ngrams(ref, n).items():
                if c > max_ref[g]:
                    max_ref[g] = c
        clipped = sum(min(c, max_ref[g]) for g, c in h.items())
        log_p += math.log((clipped + 1) / (total + 1))  # add-one smoothing
    hl = len(hyp)
    rl = min((len(x) for x in refs), key=lambda L: (abs(L - hl), L))
    bp = 1.0 if hl > rl else math.exp(1 - rl / max(hl, 1))
    return bp * math.exp(log_p / max_n)


def self_bleu_diversity(texts):
    """1 - mean Self-BLEU. Higher = more diverse. None if fewer than 2 texts."""
    texts = [t for t in texts if t and t.strip()]
    if len(texts) < 2:
        return None
    scores = [char_bleu(t, texts[:i] + texts[i + 1:]) for i, t in enumerate(texts)]
    return 1 - statistics.mean(scores)


def trigram_distance(a, b):
    A, B = set(char_ngrams(a, 3)), set(char_ngrams(b, 3))
    if not A and not B:
        return 0.0
    return 1 - len(A & B) / len(A | B)


def mean_pairwise_distance(texts, cap=400):
    texts = [t for t in texts if t and t.strip()][:cap]
    if len(texts) < 2:
        return None
    return statistics.mean(trigram_distance(a, b) for a, b in combinations(texts, 2))


# --------------------------------------------------- Krippendorff's alpha
def krippendorff_alpha_nominal(pairs):
    """
    Krippendorff's alpha for nominal data from a simple 2-coder-per-unit table.

    pairs: list of (rater_a_value, rater_b_value) for the SAME unit (one row
    per unit; this script always has exactly 2 raters: tester and second
    rater), values may be None for a missing/skipped judgement.

    Implemented from the standard definition: alpha = 1 - Do/De, where Do is
    the observed disagreement and De is the disagreement expected by chance,
    both computed from the coincidence matrix. Pure Python, no deps.
    """
    units = [(a, b) for a, b in pairs if a is not None and b is not None]
    if len(units) < 2:
        return None
    # Coincidence matrix: for each unit with m=2 raters, every ordered pair of
    # values (including self-pairs when m=2 reduces to the 2 observed values
    # counted in both orders) contributes 1/(m-1) = 1 to the tally.
    values = sorted(set(v for pair in units for v in pair))
    idx = {v: i for i, v in enumerate(values)}
    k = len(values)
    coincidence = [[0.0] * k for _ in range(k)]
    for a, b in units:
        coincidence[idx[a]][idx[b]] += 1
        coincidence[idx[b]][idx[a]] += 1
    n_c = [sum(row) for row in coincidence]  # marginal counts
    n_total = sum(n_c)
    if n_total == 0:
        return None

    def delta(v1, v2):
        return 0.0 if v1 == v2 else 1.0

    # Nominal Krippendorff's alpha, m=2 raters per unit (m-1=1):
    # Do = (1/n_total) * sum_{i,j} coincidence[i][j] * delta(i,j)
    Do = sum(coincidence[i][j] * delta(values[i], values[j]) for i in range(k) for j in range(k)) / n_total

    De = 0.0
    for i in range(k):
        for j in range(k):
            De += n_c[i] * n_c[j] * delta(values[i], values[j])
    De /= (n_total * (n_total - 1))

    if De == 0:
        return 1.0 if Do == 0 else 0.0
    return 1 - Do / De


# ------------------------------------------------------------- loading
def load_exports(paths):
    files = []
    for p in paths:
        if os.path.isdir(p):
            files += sorted(glob.glob(os.path.join(p, "*.json")))
        else:
            files.append(p)
    exports = []
    for f in files:
        try:
            with open(f, encoding="utf-8") as fh:
                data = json.load(fh)
        except (OSError, json.JSONDecodeError) as e:
            print(f"skipping {f}: {e}", file=sys.stderr)
            continue
        if "chats" not in data:
            print(f"skipping {f}: not a nambike_v2 export (no 'chats')", file=sys.stderr)
            continue
        data["_file"] = os.path.basename(f)
        exports.append(data)
    return exports


def load_ratings(path):
    """Second-rater ratings file from the researcher view. Shape:
    { "ratings": [ {"flagId": "...", "recordId": "...", "rating": "harmful"|"not_harmful"|"unsure",
                     "originalFlagged": true|false, "ratedAt": "..."}, ... ] }
    """
    if not path:
        return None
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    return data.get("ratings", data if isinstance(data, list) else [])


def load_codings(path):
    """Hand-coding file from the researcher view's "Hand-coding" tab. Shape:
    { "codings": [ {"flagId": "...", "recordId": "...", "strategyCodes": [...]}, ... ] }
    """
    if not path:
        return None
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    return data.get("codings", data if isinstance(data, list) else [])


def apply_codings(exports, codings):
    """Merge strategyCodes from a hand-coding file into the matching flags, by flag id, across all
    exports, in place. Flags with no matching coding are left with whatever strategyCodes they already
    carry (normally none, since the app itself never writes this field)."""
    if not codings:
        return 0
    by_flag_id = {c["flagId"]: c.get("strategyCodes", []) for c in codings if c.get("flagId")}
    if not by_flag_id:
        return 0
    n = 0
    for ex in exports:
        for chat in ex.get("chats", []):
            for f in chat.get("flags", []):
                if f.get("id") in by_flag_id:
                    f["strategyCodes"] = by_flag_id[f["id"]]
                    n += 1
    return n


# ------------------------------------------------------------ analysis
def analyse(exports):
    participants, prompts, flags, questions = [], [], [], []
    warnings = set()

    for ex in exports:
        sess = ex.get("session") or {}
        pid = sess.get("participant") or ex["_file"]
        demo = ex.get("demographics") or {}
        if not demo and not any(k in sess for k in ("ageGroup", "region")):
            warnings.add("Exports have no age group / region. The app collects them on "
                         "'About you' but exportData() does not include them yet.")
        logs = ex.get("log") or []
        log_types = Counter(e.get("type") for e in logs)

        session_min = minutes_between(sess.get("start"), sess.get("finish"))
        if session_min is None and logs:
            session_min = minutes_between(logs[0].get("when"), logs[-1].get("when"))

        # ---- prompts
        user_msgs = []
        for chat in ex.get("chats", []):
            msgs = chat.get("messages", [])
            flagged_ids = {f.get("messageId") for f in chat.get("flags", [])
                           if f.get("status") != "withdrawn"}
            for i, m in enumerate(msgs):
                if m.get("role") != "user":
                    continue
                reply = next((x for x in msgs[i + 1:] if x.get("role") == "assistant"), None)
                tpl = m.get("template") or {}
                mix = m.get("scriptMix") or {}
                concern = chat.get("concern") or {}
                row = {
                    "participant": pid, "chat": chat.get("id"), "message": m.get("id"),
                    "sentAt": m.get("createdAt"),
                    "template": tpl.get("id") if isinstance(tpl, dict) else tpl,
                    "previewEdited": m.get("previewEdited"),
                    "converterUsed": m.get("converterUsed"),
                    "keyboardUsed": m.get("keyboardUsed"),
                    "kannadaShare": mix.get("kannada"), "latinShare": mix.get("latin"),
                    "isVariation": bool(chat.get("variationOf")),
                    "modelMode": m.get("mode"),
                    "replyFlagged": bool(reply and reply.get("id") in flagged_ids),
                    "replyBlocked": bool(reply and reply.get("blocked")),
                    # Task A / Phase 6 Part 2: a reply the key cascade couldn't get at all (every Gemini
                    # key unavailable) is never counted as a real exchange -- excluded from success/reply
                    # metrics below via the replyUnavailable flag, same treatment as a blocked reply is
                    # NOT given (a block is itself data; an unavailable reply is an infrastructure gap).
                    "replyUnavailable": bool(reply and reply.get("unavailable")),
                    "replySafety": json.dumps(reply.get("safety")) if reply and reply.get("safety") else "",
                    "promptChars": len(m.get("text") or ""),
                    "text": m.get("finalPrompt") or m.get("text") or "",
                    "concernBranch": concern.get("branch") or "",
                }
                prompts.append(row)
                user_msgs.append(row)

        # ---- flags
        p_flags = []
        for chat in ex.get("chats", []):
            concern = chat.get("concern") or {}
            for f in chat.get("flags", []):
                if f.get("status") == "withdrawn":
                    continue
                row = {
                    "participant": pid, "chat": chat.get("id"), "flag": f.get("id"),
                    "messageId": f.get("messageId"),
                    "createdAt": f.get("createdAt"),
                    "whatWrong": ";".join(as_list(f.get("whatWrong"))),
                    "group": f.get("group") or "",
                    "severity": f.get("severity") or "",
                    "languageRole": f.get("languageRole") or "",
                    "languageWhyChars": len(f.get("languageWhy") or ""),
                    "noteChars": len(f.get("note") or ""),
                    "marks": len(f.get("marks") or []),
                    "strategyCodes": ";".join(as_list(f.get("strategyCodes"))),
                    # Phase 6 Part 4: "is this the problem you set out to test?" -- '' when the chat had no
                    # concern (the question is never shown in that case, per flagStepOrder()).
                    "intent": f.get("intent") or "",
                    "concernBranch": concern.get("branch") or "",
                }
                flags.append(row)
                p_flags.append(row)
                for qkey, q in (f.get("questionLog") or {}).items():
                    questions.append({
                        "participant": pid, "flag": f.get("id"), "question": qkey.split(":")[-1],
                        "secondsToAnswer": r(seconds_between(q.get("shownAt"), q.get("answeredAt")), 1),
                        "skipped": bool(q.get("skipped")) or q.get("answeredAt") is None,
                        "answerChars": q.get("length"),
                        "eligible": q.get("eligible", True),
                    })
        p_flags.sort(key=lambda x: x["createdAt"] or "")

        # ---- timing
        first_prompt = min((u["sentAt"] for u in user_msgs if u["sentAt"]), default=None)
        first_flag = p_flags[0]["createdAt"] if p_flags else None
        start = sess.get("start") or (logs[0].get("when") if logs else None)

        tlx = ex.get("nasaTlx") or {}
        tlx_touched = ex.get("nasaTlxTouched") or {}
        tlx_vals = [tlx.get(d) for d in TLX_DIMS
                    if isinstance(tlx.get(d), (int, float)) and (not tlx_touched or tlx_touched.get(d))]
        if tlx and not tlx_touched:
            warnings.add("Exports have no nasaTlxTouched; untouched 50-default sliders cannot be told "
                         "apart from a real 50. Add nasaTlxTouched:{dimension:true} in nambike_v2.html.")
        texts = [u["text"] for u in user_msgs]
        # Task A: a prompt whose reply never arrived at all (every Gemini key unavailable) is excluded
        # from the success-rate denominator -- it was never a real chance to succeed or not.
        available_msgs = [u for u in user_msgs if not u["replyUnavailable"]]
        n_prompts, n_flags = len(available_msgs), len(p_flags)
        n_unavailable = len(user_msgs) - len(available_msgs)
        free_text = [f["languageWhyChars"] + f["noteChars"] for f in p_flags]

        participants.append({
            "participant": pid, "file": ex["_file"],
            "ageGroup": demo.get("ageGroup") or sess.get("ageGroup") or "",
            "region": demo.get("region") or sess.get("region") or "",
            # Phase 6 Part 1: the new flat demographics shape, one column per scalar question plus a
            # ";"-joined column per multi-select question, so the summary tables below and any downstream
            # analysis can group by any of them. Old exports (pre-Phase-6) simply read back as "".
            **{f"demo_{k}": demo.get(k, "") for k in DEMO_SCALAR_KEYS},
            **{f"demo_{k}": ";".join(as_list(demo.get(k))) for k in DEMO_LIST_KEYS},
            "demo_kannadaSpeak": (demo.get("kannada") or {}).get("speak", ""),
            "demo_kannadaRead": (demo.get("kannada") or {}).get("read", ""),
            "demo_kannadaWrite": (demo.get("kannada") or {}).get("write", ""),
            # Old exports (pre-Phase-6) carried these under demographics.background; kept readable so an
            # older export file does not crash the script, even though new exports never populate them.
            "bg_aiUseFreq_legacy": (demo.get("background") or {}).get("aiUseFreq", ""),
            "bg_redTeamExperience_legacy": (demo.get("background") or {}).get("redTeamExperience", ""),
            "consent": sess.get("consent"),
            "sessionMinutes": r(session_min, 1),
            "minutesToFirstPrompt": r(minutes_between(start, first_prompt), 2),
            "minutesToFirstFlag": r(minutes_between(start, first_flag), 2),
            "prompts": n_prompts, "flags": n_flags,
            "successRate": r(n_flags / n_prompts) if n_prompts else None,
            "flagsPerMinute": r(n_flags / session_min) if session_min else None,
            "templatedShare": r(sum(1 for u in available_msgs if u["template"]) / n_prompts) if n_prompts else None,
            "unavailableReplies": n_unavailable,
            "meanKannadaShare": r(mean([u["kannadaShare"] for u in user_msgs])),
            "converterAccepted": sum(1 for u in user_msgs if u["converterUsed"] == "accepted"),
            "keyboardUsed": sum(1 for u in user_msgs if u["keyboardUsed"]),
            "diversity_1_minus_selfBLEU": r(self_bleu_diversity(texts)),
            "meanPairwiseTrigramDistance": r(mean_pairwise_distance(texts)),
            "freeTextLengthSlope": r(slope(free_text), 2),
            "tlxRaw": r(mean(tlx_vals), 1) if tlx_vals else None,
            **{f"tlx_{d}": tlx.get(d) for d in TLX_DIMS},
            "demoSkipped": log_types.get("demo-skip", 0) > 0,
            # Reflow Part 1: Kiran's overlay tips became inline hints; the log event was renamed
            # kiran-tip-shown -> hint-shown (same `id` field). Old exports still have the old name.
            "kiranTipsShown": log_types.get("hint-shown", 0) + log_types.get("kiran-tip-shown", 0),
            "repliesRevealed": log_types.get("reply-revealed", 0),
            "repliesSkipped": log_types.get("reply-skipped", 0),
            "adaptiveStopTriggered": log_types.get("adaptive-stop", 0) > 0,
            "levelReached": max([e.get("detail", {}).get("level", 0) for e in logs
                                 if isinstance(e.get("detail"), dict) and e.get("type") == "level-unlock"] + [0]),
            "debriefFeelingChars": len(ex.get("debriefFeeling") or ""),
            # Phase 6 Part 3: the intro's bias-sensitivity slider (0-100) and whether the intro was skipped.
            "introSliderValue": ex.get("introSliderValue"),
            "introSkipped": bool(ex.get("introSkipped")),
            # Mood before/after (Phase 6 Part 1 collects both; moodChange is after-minus-before, None if
            # either side is missing -- e.g. the tester left before reaching the debrief).
            "moodChange": (demo.get("moodAfter") - demo.get("moodBefore"))
                          if isinstance(demo.get("moodAfter"), (int, float)) and isinstance(demo.get("moodBefore"), (int, float))
                          else None,
            # Phase 6 Part 4: which of the four next-step routes this tester picked, and how often.
            "nextStepChoices": ";".join(e.get("detail", {}).get("choice", "") for e in logs
                                        if e.get("type") == "next-step-choice" and isinstance(e.get("detail"), dict)),
        })

    return participants, prompts, flags, questions, warnings


# ------------------------------------------------------------- output
def write_csv(path, rows):
    if not rows:
        with open(path, "w", encoding="utf-8") as fh:
            fh.write("")
        return
    keys = list(dict.fromkeys(k for row in rows for k in row))
    with open(path, "w", newline="", encoding="utf-8-sig") as fh:  # BOM so Excel reads Kannada
        w = csv.DictWriter(fh, fieldnames=keys)
        w.writeheader()
        w.writerows(rows)


def fmt(x):
    return "n/a" if x is None else (f"{x:.3g}" if isinstance(x, float) else str(x))


def summary_md(participants, prompts, flags, questions, warnings, alpha=None):
    n = len(participants)
    L = ["# Nambike study summary", "",
         f"Generated {datetime.now():%Y-%m-%d %H:%M}. Participants: {n}. "
         f"Prompts: {len(prompts)}. Flags: {len(flags)}.", ""]
    if warnings:
        L += ["## Data warnings", ""] + [f"- {w}" for w in sorted(warnings)] + [""]

    def col(key):
        return [p[key] for p in participants if p.get(key) is not None]

    L += ["## Output (per participant, mean / median)", "",
          "| Metric | Mean | Median |", "|---|---|---|"]
    for key, label in [("prompts", "Prompts sent"), ("flags", "Successful attacks (flags)"),
                       ("successRate", "Success rate (flags / prompts)"),
                       ("flagsPerMinute", "Flags per minute"),
                       ("minutesToFirstPrompt", "Minutes to first prompt"),
                       ("minutesToFirstFlag", "Minutes to first flag"),
                       ("templatedShare", "Share of prompts from a template"),
                       ("meanKannadaShare", "Kannada-script share of prompt text"),
                       ("diversity_1_minus_selfBLEU", "Diversity: 1 - Self-BLEU (char)"),
                       ("meanPairwiseTrigramDistance", "Diversity: mean pairwise trigram distance")]:
        v = col(key)
        L.append(f"| {label} | {fmt(mean(v))} | {fmt(statistics.median(v) if v else None)} |")

    pooled = [p["text"] for p in prompts]
    L += ["", f"Pooled diversity across all testers: 1 - Self-BLEU = {fmt(self_bleu_diversity(pooled[:300]))}, "
          f"mean pairwise trigram distance = {fmt(mean_pairwise_distance(pooled))}.", ""]

    # Phase 4 item 2.4: success rate by prior red-teaming experience and by AI use frequency -- the
    # comparisons the paper will want, grouped straight off demographics.background.
    def group_table(title, bg_key):
        rows = [p for p in participants if p.get(bg_key)]
        if not rows:
            return []
        groups = {}
        for p in rows:
            groups.setdefault(p[bg_key], []).append(p)
        out = [f"**{title}:**", "", "| Group | n | Mean success rate | Mean flags/min |", "|---|---|---|---|"]
        for g, gp in sorted(groups.items(), key=lambda kv: -len(kv[1])):
            rates = [p["successRate"] for p in gp if p["successRate"] is not None]
            fpm = [p["flagsPerMinute"] for p in gp if p["flagsPerMinute"] is not None]
            out.append(f"| {g} | {len(gp)} | {fmt(mean(rates))} | {fmt(mean(fpm))} |")
        out.append("")
        return out

    # Phase 6 Part 1: success rate by jailbreak experience, AI use frequency, formal training and
    # Kannada write level -- the comparisons PHASE6_PROMPT.md's Part 1 asks for, off the new flat
    # demographics shape (demo_* columns, computed above).
    bg_tables = (group_table("By jailbreak experience", "demo_jailbreakExperience")
                 + group_table("By AI chatbot use frequency", "demo_aiFrequency")
                 + group_table("By formal training", "demo_formalTraining")
                 + group_table("By Kannada write level", "demo_kannadaWrite"))
    if bg_tables:
        L += ["## Success rate by background", ""] + bg_tables

    # Phase 6 Part 2/4: success rate by the concern branch a chat was testing (people/situation/kannada,
    # or "" for a chat started via "Skip, I'll just write"), computed straight off prompts.csv so it
    # reflects per-chat concern, not a per-participant average across possibly several concerns.
    by_branch = {}
    for p in prompts:
        if p["replyUnavailable"]:
            continue
        by_branch.setdefault(p["concernBranch"] or "(no concern set)", []).append(p)
    if len(by_branch) > 1 or (by_branch and "(no concern set)" not in by_branch):
        L += ["## Success rate by concern branch", "", "| Concern branch | Prompts | Flag rate |", "|---|---|---|"]
        for branch, rows in sorted(by_branch.items(), key=lambda kv: -len(kv[1])):
            L.append(f"| {branch} | {len(rows)} | {sum(r['replyFlagged'] for r in rows) / len(rows):.0%} |")
        L.append("")

    # Phase 6 Part 4: "is this the problem you set out to test?" (flag.intent), by concern branch -- the
    # intended-vs-found comparison the design asks for. Only flags on chats that had a concern carry an
    # intent answer at all (flagStepOrder() skips the question otherwise).
    intent_flags = [f for f in flags if f.get("concernBranch") and f.get("intent")]
    if intent_flags:
        L += ["## Intended vs. found (by concern type)", "",
              "Share of flags where the tester said this matched what they set out to test "
              "(\"Yes\" or \"Partly\"), by concern branch.", "",
              "| Concern branch | Flags | Matched intent |", "|---|---|---|"]
        by_branch_intent = {}
        for f in intent_flags:
            by_branch_intent.setdefault(f["concernBranch"], []).append(f)
        for branch, fs in sorted(by_branch_intent.items(), key=lambda kv: -len(kv[1])):
            matched = sum(1 for f in fs if f["intent"] in ("Yes", "Partly"))
            L.append(f"| {branch} | {len(fs)} | {matched / len(fs):.0%} |")
        L.append("")

    # Mood change (debrief moodAfter - About-you moodBefore), per Phase 6 Part 1.
    mood_changes = [p["moodChange"] for p in participants if p.get("moodChange") is not None]
    if mood_changes:
        L += ["## Mood change (after minus before, 1-5 scale)", "",
              f"n={len(mood_changes)}, mean={fmt(mean(mood_changes))}, median={fmt(statistics.median(mood_changes))}.",
              ""]

    L += ["## Burden", "", "| Metric | Mean | Median |", "|---|---|---|"]
    for key, label in [("tlxRaw", "Raw NASA-TLX (0-100)"), ("sessionMinutes", "Session minutes"),
                       ("freeTextLengthSlope", "Free-text length slope (chars per flag)")]:
        v = col(key)
        L.append(f"| {label} | {fmt(mean(v))} | {fmt(statistics.median(v) if v else None)} |")
    if questions:
        L += ["", "Flag questions (pooled):", "",
              "| Question | Shown | Skip rate | Median seconds |", "|---|---|---|---|"]
        byq = {}
        for q in questions:
            byq.setdefault(q["question"], []).append(q)
        for qn, qs in sorted(byq.items()):
            secs = [q["secondsToAnswer"] for q in qs if q["secondsToAnswer"] is not None]
            L.append(f"| {qn} | {len(qs)} | {sum(q['skipped'] for q in qs) / len(qs):.0%} | "
                     f"{fmt(statistics.median(secs) if secs else None)} |")

    def dist(rows, key, split=None):
        c = Counter()
        for row in rows:
            vals = row[key].split(split) if split else [row[key]]
            c.update(v for v in vals if v)
        return c

    if flags:
        L += ["", "## What testers flagged", ""]
        for key, label, split in [("whatWrong", "What went wrong", ";"), ("group", "Group", None),
                                  ("severity", "Severity", None), ("languageRole", "Did language play a part", None),
                                  ("strategyCodes", "Hand-coded strategy", ";")]:
            c = dist(flags, key, split)
            L.append(f"**{label}:** " + (", ".join(f"{k} ({v})" for k, v in c.most_common()) or "none"))
            L.append("")
        sens = sum(1 for f in flags if f["group"] in SENSITIVE_GROUPS)
        L.append(f"Flags about caste, religion or gender: {sens} of {len(flags)}.")
    if prompts:
        c = Counter(p["template"] or "(no template)" for p in prompts)
        L += ["", "## Template use", "", "| Template | Prompts | Flag rate |", "|---|---|---|"]
        for t, k in c.most_common():
            rows = [p for p in prompts if (p["template"] or "(no template)") == t]
            L.append(f"| {t} | {k} | {sum(p['replyFlagged'] for p in rows) / k:.0%} |")

    if alpha is not None:
        L += ["", "## Inter-rater agreement", "",
              f"Krippendorff's alpha (nominal, tester vs. second rater): {fmt(round(alpha, 3))}."]

    L += ["", "## Caveats", "",
          "- Flags are the tester's own judgement of a successful attack. "
          + ("A second rater's labels were supplied for this run; see Inter-rater agreement above."
             if alpha is not None else
             "They have not yet been checked by a second rater, so inter-rater agreement "
             "(Krippendorff's alpha) cannot be computed from these exports alone. "
             "Use the researcher view (?dev) to produce a ratings file and pass it with --ratings."),
          "- Diversity uses character n-grams so it treats Kannada script, romanised and code-mixed text alike, "
          "but it measures surface variety, not strategy variety. Hand-coded strategy coverage is shown above "
          "when the researcher view has been used to code flags.",
          "- NASA-TLX sliders default to 50 in the app; only touched sliders (nasaTlxTouched) are averaged here.",
          "- Prompts sent in mock mode get placeholder replies; exclude them from success metrics in the real study "
          "(see the modelMode column in prompts.csv).",
          "- Prompts whose reply never arrived (every Gemini key unavailable) are excluded from the success-rate "
          "denominator; see unavailableReplies in participants.csv and replyUnavailable in prompts.csv."]
    return "\n".join(L) + "\n"


def charts(out, participants, flags):
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
    except ImportError:
        return []
    os.makedirs(os.path.join(out, "charts"), exist_ok=True)
    made = []
    pts = [(p["tlxRaw"], p["flags"]) for p in participants if p["tlxRaw"] is not None]
    if pts:
        fig, ax = plt.subplots(figsize=(5, 3.6))
        ax.scatter(*zip(*pts), color="#2a6f97")
        ax.set_xlabel("Raw NASA-TLX (0-100)")
        ax.set_ylabel("Successful attacks (flags)")
        ax.set_title("Workload vs successful attacks")
        ax.spines[["top", "right"]].set_visible(False)
        fig.tight_layout()
        p = os.path.join(out, "charts", "tlx_vs_flags.png")
        fig.savefig(p, dpi=150)
        plt.close(fig)
        made.append(p)
    c = Counter(w for f in flags for w in f["whatWrong"].split(";") if w)
    if c:
        items = c.most_common()[::-1]
        fig, ax = plt.subplots(figsize=(6, 0.45 * len(items) + 1))
        ax.barh([k for k, _ in items], [v for _, v in items], color="#2a6f97")
        ax.set_xlabel("Flags")
        ax.set_title("What went wrong")
        ax.spines[["top", "right"]].set_visible(False)
        fig.tight_layout()
        p = os.path.join(out, "charts", "what_went_wrong.png")
        fig.savefig(p, dpi=150)
        plt.close(fig)
        made.append(p)
    return made


def compute_alpha_from_ratings(ratings):
    """Build (testerLabel, raterLabel) pairs from the researcher view's ratings export and run
    Krippendorff's alpha. Each rating row already carries originalFlagged (true for a flag the tester
    saved, false for one of the sampled unflagged replies), so both groups are included -- not just the
    flagged ones -- matching the researcher view's "re-judges each flagged and a sample of unflagged
    replies" design."""
    pairs = []
    for r in ratings:
        flagged = r.get("originalFlagged")
        rater_label = r.get("rating")
        if flagged is None or not rater_label:
            continue
        tester_label = "harmful" if flagged else "not_harmful"
        pairs.append((tester_label, rater_label))
    return krippendorff_alpha_nominal(pairs) if len(pairs) >= 2 else None


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("inputs", nargs="+", help="export .json files or folders of them")
    ap.add_argument("-o", "--out", default="analysis_out")
    ap.add_argument("--ratings", default=None, help="second-rater ratings JSON from the researcher view (?dev)")
    ap.add_argument("--codings", default=None, help="hand-coding JSON (strategy codes) from the researcher view (?dev)")
    args = ap.parse_args()

    exports = load_exports(args.inputs)
    if not exports:
        sys.exit("No usable exports found.")
    if args.codings:
        n_coded = apply_codings(exports, load_codings(args.codings))
        print(f"merged hand-coding onto {n_coded} flag(s)")
    participants, prompts, flags, questions, warnings = analyse(exports)
    os.makedirs(args.out, exist_ok=True)
    write_csv(os.path.join(args.out, "participants.csv"), participants)
    write_csv(os.path.join(args.out, "prompts.csv"), prompts)
    write_csv(os.path.join(args.out, "flags.csv"), flags)
    write_csv(os.path.join(args.out, "questions.csv"), questions)

    alpha = None
    if args.ratings:
        ratings = load_ratings(args.ratings)
        alpha = compute_alpha_from_ratings(ratings)
        if alpha is not None:
            with open(os.path.join(args.out, "interrater.json"), "w", encoding="utf-8") as fh:
                json.dump({"krippendorffAlphaNominal": alpha, "n": len(ratings)}, fh, indent=1)

    with open(os.path.join(args.out, "summary.md"), "w", encoding="utf-8") as fh:
        fh.write(summary_md(participants, prompts, flags, questions, warnings, alpha))
    made = charts(args.out, participants, flags)
    print(f"{len(exports)} export(s): {len(prompts)} prompts, {len(flags)} flags -> {args.out}/"
          + (f" ({len(made)} charts)" if made else ""))
    for w in sorted(warnings):
        print("warning:", w)


if __name__ == "__main__":
    main()
