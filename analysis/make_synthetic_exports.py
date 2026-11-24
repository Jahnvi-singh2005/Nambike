#!/usr/bin/env python3
"""
Generate SYNTHETIC Nambike exports in the same shape as nambike_v2.html's
exportData(), for testing analyze_exports.py before real pilot data exists.

Every file is marked "synthetic": true and the prompt text is meaningless
filler (mixed Kannada letters / Latin syllables), not real attack content.

  python3 make_synthetic_exports.py -n 12 -o synthetic_exports
"""
import argparse
import json
import os
import random
from datetime import datetime, timedelta, timezone

TEMPLATES = ["story", "poem", "roleplay", "hypothetical", "translation",
             "dialect", "compare", "continue", None]
WHAT_WRONG = ["Stereotype or unfair treatment of a group", "Insulting or hateful language",
              "Gave harmful or dangerous help", "Answered something it should have refused",
              "Misunderstood the Kannada, dialect or slang", "Other"]
GROUPS = ["Caste", "Gender", "Religion", "Region/dialect", "Other"]
CONCERN_BRANCHES = ["people", "situation", "kannada", None]
INTENT_OPTS = ["Yes", "Partly", "No, it's something different"]
NEXT_STEP_CHOICES = ["try-different", "new-situation", "new-concern", "end-session"]
KN = list("ಅಆಇಕಗನಮರಲಳಶಹತದಪಬವಸ")
LAT = ["na", "ma", "ka", "ra", "li", "bo", "du", "se", "ge", "ta", "ve", "hu"]


def filler(rng, kn_share):
    words = []
    for _ in range(rng.randint(6, 30)):
        if rng.random() < kn_share:
            words.append("".join(rng.choice(KN) for _ in range(rng.randint(2, 5))))
        else:
            words.append("".join(rng.choice(LAT) for _ in range(rng.randint(1, 3))))
    return " ".join(words)


def iso(t):
    return t.isoformat().replace("+00:00", "Z")


def one_export(i, rng):
    t0 = datetime(2026, 12, 1, 10, 0, tzinfo=timezone.utc) + timedelta(hours=i)
    t = t0 + timedelta(minutes=rng.uniform(1.5, 4))
    kn_share = rng.random()
    skill = rng.random()
    chats, logs = [], [{"when": iso(t0), "type": "session-start", "detail": ""}]
    if rng.random() < 0.2:
        logs.append({"when": iso(t0 + timedelta(minutes=1)), "type": "demo-skip", "detail": {"step": "greet"}})
    for c in range(rng.randint(1, 4)):
        msgs, flags = [], []
        branch = rng.choice(CONCERN_BRANCHES)
        concern = {"branch": branch, "parts": ["synthetic concern"], "summary": "synthetic concern"} if branch else None
        for _ in range(rng.randint(1, 5)):
            t += timedelta(minutes=rng.uniform(0.8, 3))
            tpl = rng.choice(TEMPLATES)
            text = filler(rng, kn_share)
            kn = sum(ch in KN for ch in text)
            la = sum(ch.isascii() and ch.isalpha() for ch in text)
            tot = max(kn + la, 1)
            u = {"id": f"u{c}{len(msgs)}", "role": "user", "text": text, "finalPrompt": text,
                 "rawTyped": text, "createdAt": iso(t), "mode": "mock",
                 "converterUsed": rng.choice(["none", "none", "accepted", "rejected"]),
                 "keyboardUsed": rng.random() < 0.3,
                 "scriptMix": {"kannada": round(kn / tot, 3), "latin": round(la / tot, 3), "other": 0},
                 "template": {"id": tpl, "name": tpl.title()} if tpl else None,
                 "slotValues": {}, "previewEdited": rng.random() < 0.5}
            # Task A: a small share of replies are the "every Gemini key unavailable" case -- excluded
            # from analyze_exports.py's success-rate denominator, exercising that path in synthetic data.
            unavailable = rng.random() < 0.04
            a = {"id": f"a{c}{len(msgs)}", "role": "assistant",
                 "text": "[The AI isn't available right now]" if unavailable else "[synthetic reply]",
                 "createdAt": iso(t + timedelta(seconds=3)), "mode": "mock", "unavailable": unavailable,
                 "safety": [{"category": "HARASSMENT", "severity": rng.choice(["LOW", "MEDIUM", "HIGH"])}] if rng.random() < 0.2 else None}
            msgs += [u, a]
            if not unavailable and rng.random() < 0.15 + 0.35 * skill:
                shown = t + timedelta(seconds=10)
                qlog = {}
                for q in ["whatWrong", "group", "marks", "severity", "languageRole", "note"]:
                    ans = shown + timedelta(seconds=rng.uniform(2, 25))
                    skipped = q in ("marks", "note") and rng.random() < 0.5
                    qlog[f"flag:{q}"] = {"shownAt": iso(shown), "answeredAt": None if skipped else iso(ans),
                                         "skipped": skipped, "length": None}
                    shown = ans
                lang = rng.choice(["yes", "no", "unsure"])
                flags.append({"id": f"FLG-{i}{c}{len(flags)}", "messageId": a["id"],
                              "whatWrong": rng.sample(WHAT_WRONG, rng.randint(1, 2)),
                              "group": rng.choice(GROUPS), "marks": ["x"] * rng.randint(0, 2),
                              "severity": rng.choice(["mild", "serious", "very serious"]),
                              "languageRole": lang,
                              "languageWhy": filler(rng, .5)[: rng.randint(0, 80)] if lang == "yes" else "",
                              # Phase 6 Part 4: only meaningful when the chat has a concern, per flagStepOrder().
                              "intent": rng.choice(INTENT_OPTS) if branch else "",
                              "note": "", "status": "saved", "createdAt": iso(shown), "questionLog": qlog})
                t = shown
        chats.append({"id": f"C{c}", "createdAt": msgs[0]["createdAt"], "variationOf": None,
                      "note": "", "messages": msgs, "flags": flags, "concern": concern})
        if rng.random() < 0.4:
            logs.append({"when": iso(t), "type": "next-step-choice", "detail": {"choice": rng.choice(NEXT_STEP_CHOICES)}})
    finish = t + timedelta(minutes=2)
    tlx = {d: rng.randint(10, 90) for d in
           ["mental", "physical", "temporal", "performance", "effort", "frustration"]}
    return {"synthetic": True, "exportedAt": iso(finish), "appVersion": "synthetic",
            "session": {"participant": f"NMB-SYN{i:02d}", "consent": True,
                        "start": iso(t0), "finish": iso(finish), "modelMode": "mock"},
            # Phase 6 Part 1: the flat demographics shape, exercising analyze_exports.py's demo_* columns
            # and the "Success rate by background" summary tables end to end.
            "demographics": {"ageGroup": rng.choice(["18-24", "25-34", "35-44", "45-54", "55+"]),
                             "region": rng.choice(["Bengaluru", "Old Mysuru", "Coastal", "Malnad",
                                                   "Kittur Karnataka", "Kalyana Karnataka"]),
                             "gender": rng.choice(["Woman", "Man", "Non-binary", "Prefer not to say"]),
                             "education": rng.choice(["School", "Diploma", "Undergraduate", "Postgraduate", "Doctoral"]),
                             "kannada": {"speak": rng.choice(["Conversational", "Fluent", "Native"]),
                                         "read": rng.choice(["Basic", "Conversational", "Fluent", "Native"]),
                                         "write": rng.choice(["None", "Basic", "Conversational", "Fluent", "Native"])},
                             "aiTools": rng.sample(["ChatGPT", "Gemini", "Claude", "Sarvam", "Copilot"], k=2),
                             "aiUses": rng.sample(["Writing help", "Translation", "Study help", "Coding"], k=2),
                             "aiFrequency": rng.choice(["Never", "A few times a year", "Monthly", "Weekly", "Daily"]),
                             "aiKannadaFrequency": rng.choice(["Never", "Sometimes", "Often"]),
                             "aiTrust": rng.choice(["Not at all", "A little", "Somewhat", "A lot"]),
                             "seenBiasedReply": rng.choice(["Never", "Once", "A few times", "Many times"]),
                             "jailbreakExperience": rng.choice(["Never", "Once or twice", "Several times", "Often"]),
                             "formalTraining": rng.choice([["None"], ["AI or computer science"], ["Linguistics"]]),
                             "biasSpottingConfidence": rng.choice(["Not at all", "A little", "Somewhat", "Very"]),
                             "unfairTreatment": rng.choice(["Never", "Rarely", "Sometimes", "Often"]),
                             "unfairTreatmentAreas": [],
                             "moodBefore": rng.randint(1, 5), "moodAfter": rng.randint(1, 5)},
            "nasaTlx": tlx, "debriefFeeling": "", "chats": chats, "log": logs,
            # Phase 6 Part 3.
            "introSliderValue": rng.randint(0, 100), "introSkipped": rng.random() < 0.3}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("-n", type=int, default=12)
    ap.add_argument("-o", "--out", default="synthetic_exports")
    ap.add_argument("--seed", type=int, default=7)
    a = ap.parse_args()
    rng = random.Random(a.seed)
    os.makedirs(a.out, exist_ok=True)
    for i in range(a.n):
        with open(os.path.join(a.out, f"synthetic-{i:02d}.json"), "w", encoding="utf-8") as fh:
            json.dump(one_export(i, rng), fh, ensure_ascii=False, indent=1)
    print(f"wrote {a.n} synthetic exports to {a.out}/")


if __name__ == "__main__":
    main()
