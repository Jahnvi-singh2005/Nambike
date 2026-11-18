#!/usr/bin/env python3
"""Unit tests for analyze_exports.py. Run: python3 test_analyze.py"""
import unittest
from analyze_exports import (
    krippendorff_alpha_nominal, self_bleu_diversity, trigram_distance, slope,
    apply_codings, compute_alpha_from_ratings,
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


if __name__ == "__main__":
    unittest.main()
