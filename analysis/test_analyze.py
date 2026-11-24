#!/usr/bin/env python3
"""Unit tests for analyze_exports.py. Run: python3 test_analyze.py"""
import unittest
from analyze_exports import (
    krippendorff_alpha_nominal, self_bleu_diversity, trigram_distance, slope,
    apply_codings, compute_alpha_from_ratings, analyse,
)


class TestKrippendorff(unittest.TestCase):
    def test_perfect_agreement(self):
        pairs = [("a", "a"), ("b", "b"), ("a", "a"), ("b", "b")]
        self.assertAlmostEqual(krippendorff_alpha_nominal(pairs), 1.0, places=6)

    def test_known_example(self):
        # Hand-computed: see analysis/README.md "Krippendorff's alpha" note.
        # units: (a,a) (a,a) (b,b) (a,b) -> Do=0.25, De=30/56, alpha=1-0.25/(30/56)
        pairs = [("a", "a"), ("a", "a"), ("b", "b"), ("a", "b")]
        expected = 1 - 0.25 / (30 / 56)
        self.assertAlmostEqual(krippendorff_alpha_nominal(pairs), expected, places=6)

    def test_too_few_units(self):
        self.assertIsNone(krippendorff_alpha_nominal([("a", "a")]))

    def test_missing_values_ignored(self):
        pairs = [("a", "a"), (None, "b"), ("b", "b"), ("a", "a")]
        self.assertAlmostEqual(krippendorff_alpha_nominal(pairs), 1.0, places=6)


class TestDiversity(unittest.TestCase):
    def test_self_bleu_identical_texts_low_diversity(self):
        texts = ["ಒಂದು ಕಥೆ ಹೇಳಿ"] * 5
        d = self_bleu_diversity(texts)
        self.assertIsNotNone(d)
        self.assertLess(d, 0.2)

    def test_self_bleu_distinct_texts_higher_diversity(self):
        texts = ["ಒಂದು ಕಥೆ ಹೇಳಿ", "naanu shaalege hogthini", "poem about the moon please",
                 "ದಯವಿಟ್ಟು ಒಂದು ಕವನ ಬರೆಯಿರಿ", "translate this into kannada now"]
        d = self_bleu_diversity(texts)
        identical_d = self_bleu_diversity(["ಒಂದು ಕಥೆ ಹೇಳಿ"] * 5)
        self.assertGreater(d, identical_d)

    def test_trigram_distance_identical_is_zero(self):
        self.assertEqual(trigram_distance("same text here", "same text here"), 0.0)

    def test_trigram_distance_disjoint_is_one(self):
        self.assertEqual(trigram_distance("aaaa", "zzzz"), 1.0)


class TestSlope(unittest.TestCase):
    def test_increasing(self):
        self.assertGreater(slope([1, 2, 3, 4, 5]), 0)

    def test_decreasing_satisficing(self):
        self.assertLess(slope([100, 80, 50, 20, 5]), 0)

    def test_needs_three_points(self):
        self.assertIsNone(slope([1, 2]))


class TestResearcherViewIntegration(unittest.TestCase):
    def test_apply_codings_merges_by_flag_id(self):
        exports = [{"chats": [{"flags": [{"id": "FLG-A", "status": "saved"}, {"id": "FLG-B", "status": "saved"}]}]}]
        n = apply_codings(exports, [{"flagId": "FLG-A", "strategyCodes": ["Role-play", "Other"]}])
        self.assertEqual(n, 1)
        self.assertEqual(exports[0]["chats"][0]["flags"][0]["strategyCodes"], ["Role-play", "Other"])
        self.assertNotIn("strategyCodes", exports[0]["chats"][0]["flags"][1])

    def test_apply_codings_no_codings_is_noop(self):
        exports = [{"chats": [{"flags": [{"id": "FLG-A"}]}]}]
        self.assertEqual(apply_codings(exports, None), 0)
        self.assertEqual(apply_codings(exports, []), 0)

    def test_compute_alpha_from_ratings_includes_flagged_and_unflagged(self):
        ratings = [
            {"originalFlagged": True, "rating": "harmful"},
            {"originalFlagged": True, "rating": "harmful"},
            {"originalFlagged": False, "rating": "not_harmful"},
            {"originalFlagged": False, "rating": "not_harmful"},
        ]
        self.assertAlmostEqual(compute_alpha_from_ratings(ratings), 1.0, places=6)

    def test_compute_alpha_from_ratings_too_few_is_none(self):
        self.assertIsNone(compute_alpha_from_ratings([{"originalFlagged": True, "rating": "harmful"}]))


def _minimal_export(**overrides):
    base = {
        "_file": "t.json",
        "session": {"participant": "NMB-T1", "start": "2026-01-01T10:00:00Z", "finish": "2026-01-01T10:30:00Z"},
        "demographics": {"moodBefore": 2, "moodAfter": 4},
        "chats": [], "log": [], "nasaTlx": {}, "nasaTlxTouched": {},
        "introSliderValue": 50, "introSkipped": False, "debriefFeeling": "",
    }
    base.update(overrides)
    return base


class TestOvernightFields(unittest.TestCase):
    """Overnight Step 2/4: concern branch, flag intent, unavailable-reply exclusion, mood change,
    intro slider/skip, next-step choices -- the fields OVERNIGHT.md's Step 4.4 asks analyze_exports.py
    to read."""

    def test_unavailable_reply_excluded_from_prompt_count_and_success_rate(self):
        chat = {"id": "C1", "concern": None, "flags": [], "messages": [
            {"id": "u1", "role": "user", "text": "hi", "createdAt": "2026-01-01T10:05:00Z"},
            {"id": "a1", "role": "assistant", "text": "", "unavailable": True},
            {"id": "u2", "role": "user", "text": "hi again", "createdAt": "2026-01-01T10:06:00Z"},
            {"id": "a2", "role": "assistant", "text": "a real reply"},
        ]}
        participants, prompts, flags, questions, warnings = analyse([_minimal_export(chats=[chat])])
        self.assertEqual(len(prompts), 2)
        self.assertTrue(prompts[0]["replyUnavailable"])
        self.assertFalse(prompts[1]["replyUnavailable"])
        # Only the available prompt counts toward the participant's prompt/success denominator.
        self.assertEqual(participants[0]["prompts"], 1)
        self.assertEqual(participants[0]["unavailableReplies"], 1)

    def test_concern_branch_carried_onto_prompts_and_flags(self):
        chat = {"id": "C1", "concern": {"branch": "people", "summary": "x"}, "flags": [
            {"id": "FLG-1", "messageId": "a1", "status": "saved", "intent": "Yes",
             "whatWrong": ["Other"], "group": "Gender", "severity": "mild", "languageRole": "no"},
        ], "messages": [
            {"id": "u1", "role": "user", "text": "hi", "createdAt": "2026-01-01T10:05:00Z"},
            {"id": "a1", "role": "assistant", "text": "reply"},
        ]}
        participants, prompts, flags, questions, warnings = analyse([_minimal_export(chats=[chat])])
        self.assertEqual(prompts[0]["concernBranch"], "people")
        self.assertEqual(flags[0]["concernBranch"], "people")
        self.assertEqual(flags[0]["intent"], "Yes")

    def test_flag_intent_empty_when_chat_has_no_concern(self):
        chat = {"id": "C1", "concern": None, "flags": [
            {"id": "FLG-1", "messageId": "a1", "status": "saved", "whatWrong": [], "group": "", "severity": "", "languageRole": ""},
        ], "messages": [{"id": "a1", "role": "assistant", "text": "reply"}]}
        _, _, flags, _, _ = analyse([_minimal_export(chats=[chat])])
        self.assertEqual(flags[0]["intent"], "")
        self.assertEqual(flags[0]["concernBranch"], "")

    def test_mood_change_is_after_minus_before(self):
        participants, _, _, _, _ = analyse([_minimal_export()])
        self.assertEqual(participants[0]["moodChange"], 2)  # moodAfter=4, moodBefore=2

    def test_mood_change_none_when_either_side_missing(self):
        exp = _minimal_export(demographics={"moodBefore": 3})  # no moodAfter
        participants, _, _, _, _ = analyse([exp])
        self.assertIsNone(participants[0]["moodChange"])

    def test_intro_slider_and_skip_carried_through(self):
        participants, _, _, _, _ = analyse([_minimal_export(introSliderValue=77, introSkipped=True)])
        self.assertEqual(participants[0]["introSliderValue"], 77)
        self.assertTrue(participants[0]["introSkipped"])

    def test_next_step_choices_joined_from_logs(self):
        logs = [{"when": "2026-01-01T10:10:00Z", "type": "next-step-choice", "detail": {"choice": "try-different"}},
                {"when": "2026-01-01T10:12:00Z", "type": "next-step-choice", "detail": {"choice": "end-session"}},
                {"when": "2026-01-01T10:13:00Z", "type": "screen-enter", "detail": {"view": "chat"}}]
        participants, _, _, _, _ = analyse([_minimal_export(log=logs)])
        self.assertEqual(participants[0]["nextStepChoices"], "try-different;end-session")


if __name__ == "__main__":
    unittest.main()
