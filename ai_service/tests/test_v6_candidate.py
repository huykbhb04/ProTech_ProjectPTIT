"""Small invariants for the unpromoted v6 model candidate."""
import sys
import unittest
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ml.training.train_v6_candidate import conformal_quantile, prepare_features, split_groups


class CandidateTests(unittest.TestCase):
    def test_missing_numeric_values_remain_missing(self):
        frame = pd.DataFrame([{"property_type": "Phòng trọ", "district": "Đống Đa",
                               "area_m2": 25, "floor": None, "has_wifi": None}])
        features = prepare_features(frame)
        self.assertTrue(np.isnan(features.loc[0, "floor"]))
        self.assertTrue(np.isnan(features.loc[0, "has_wifi"]))

    def test_conformal_uses_finite_sample_rank(self):
        self.assertEqual(conformal_quantile([0.1, 0.3, 0.2, 0.4], alpha=0.25), 0.4)

    def test_duplicates_do_not_cross_group_split(self):
        frame = pd.DataFrame({"listing_id": ["same", "same", "other-1", "other-2", "other-3",
                                             "other-4", "other-5", "other-6", "other-7", "other-8"]})
        train, test, info = split_groups(frame)
        train_keys = set(frame.iloc[train]["listing_id"])
        test_keys = set(frame.iloc[test]["listing_id"])
        self.assertFalse(train_keys & test_keys)
        self.assertEqual(info["duplicate_groups"], 1)


if __name__ == "__main__":
    unittest.main()
