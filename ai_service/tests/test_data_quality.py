"""Regression checks for location and feature missingness policy."""
import sys
import unittest
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ml.data_pipeline.data_quality import infer_row_provenance, normalize_binary, normalize_district
from ml.data_pipeline.build_dataset_v6 import _prepare_row, classify


class DataQualityTests(unittest.TestCase):
    def test_unknown_district_is_not_cau_giay(self):
        for value in (None, "", "unknown", "Quận không tồn tại"):
            self.assertIsNone(normalize_district(value))
        self.assertEqual(normalize_district("Quận Cầu Giấy"), "Cầu Giấy")

    def test_unknown_amenity_is_not_absent(self):
        self.assertIsNone(normalize_binary(None))
        self.assertEqual(normalize_binary(0), 0)
        self.assertEqual(normalize_binary(1), 1)

    def test_missing_location_and_features_quarantined(self):
        row = pd.Series({
            "district": None, "ward": None, "property_type": "Phòng trọ",
            "area_m2": 20, "price_vnd": 3000000,
            "raw_title": "Phòng gần Cầu Giấy", "has_ac": None,
            "floor": None, "total_floors": None,
        })
        prepared = _prepare_row(row)
        self.assertIsNone(prepared["district"])
        self.assertEqual(prepared["district_source"], "unknown")
        self.assertEqual(prepared["is_floor_missing"], 1)
        self.assertEqual(prepared["is_has_ac_missing"], 1)
        self.assertIsNone(prepared["has_ac"])
        self.assertEqual(classify(prepared), ("quarantine", "unknown_district"))

    def test_observed_zero_is_preserved(self):
        row = pd.Series({"district": "Đống Đa", "floor": 3, "has_wifi": 0})
        quality = infer_row_provenance(row)
        self.assertEqual(quality["district"], "Đống Đa")
        self.assertEqual(quality["floor_source"], "structured")
        self.assertEqual(quality["has_wifi"], 0)
        self.assertEqual(quality["is_has_wifi_missing"], 0)
    def test_crawled_zero_is_unverified_not_confirmed_absent(self):
        row = pd.Series({
            "district": "Đống Đa", "ward": "Phường Láng Hạ",
            "property_type": "Phòng trọ", "price_vnd": 3000000,
            "area_m2": 20, "has_wifi": 0,
        })
        prepared = _prepare_row(row)
        self.assertIsNone(prepared["has_wifi"])
        self.assertEqual(prepared["has_wifi_source"], "unverified_zero")
        self.assertEqual(prepared["is_has_wifi_missing"], 1)

    def test_district_as_ward_requires_review(self):
        row = pd.Series({
            "district": "Gia Lâm", "ward": "Xã Gia Lâm",
            "property_type": "Căn hộ chung cư", "price_vnd": 6500000,
            "area_m2": 43,
        })
        self.assertEqual(classify(_prepare_row(row)), ("quarantine", "district_used_as_ward"))


if __name__ == "__main__":
    unittest.main()
