"""Tests for crawler tri-state amenity extraction."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "crawler"))
from amenity_states import extract_amenity_states, numeric_projection
from multi_source_crawler import extract_features_common


class AmenityTriStateTests(unittest.TestCase):
    def test_positive_negative_and_not_mentioned(self):
        facts = extract_amenity_states("Phòng có điều hòa, không có wifi. Có chỗ để xe")
        self.assertEqual(facts["has_ac"]["state"], "positive")
        self.assertEqual(facts["has_wifi"]["state"], "negative")
        self.assertEqual(facts["has_parking"]["state"], "positive")
        self.assertEqual(facts["has_fridge"]["state"], "not_mentioned")
        self.assertIsNone(numeric_projection(facts)["has_fridge"])

    def test_negation_does_not_become_positive(self):
        facts = extract_amenity_states("Phòng không có điều hòa và chưa có máy giặt")
        projected = numeric_projection(facts)
        self.assertEqual(facts["has_ac"]["state"], "negative")
        self.assertEqual(facts["has_washing_machine"]["state"], "negative")
        self.assertEqual(projected["has_ac"], 0)
        self.assertEqual(projected["has_washing_machine"], 0)

    def test_unknown_is_not_negative(self):
        facts = extract_features_common("Phòng đẹp, gần trường", "", "")
        for field in ("has_ac", "has_wifi", "has_elevator", "has_fridge"):
            self.assertEqual(facts["amenity_states"][field]["state"], "not_mentioned")
            self.assertIsNone(facts[field])


if __name__ == "__main__":
    unittest.main()
