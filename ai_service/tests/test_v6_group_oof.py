import unittest

import numpy as np
import pandas as pd

from ml.features.v6_group_oof import (
    GroupOOFConfig,
    GroupOOFStat,
    build_group_keys,
    group_identity_metadata,
)


class V6GroupOOFTests(unittest.TestCase):
    def setUp(self):
        self.frame = pd.DataFrame({
            "property_type": ["Phòng trọ"] * 8,
            "district": ["Đống Đa"] * 8,
            "ward": ["W1", "W1", "W2", "W2", "W3", "W3", "W4", "W4"],
            "listing_id": ["a", "a", "b", "b", "c", "c", "d", "d"],
            "source_url": [None] * 8,
            "raw_title": ["Same"] * 8,
            "area_m2": [20] * 8,
        })
        self.target = np.array([100, 100, 200, 200, 300, 300, 400, 400], dtype=float)

    def test_oof_is_group_disjoint_and_not_own_group_target(self):
        stat = GroupOOFStat(GroupOOFConfig(("property_type", "district"), n_splits=4, min_train_groups=4), "te")
        encoded = stat.fit_transform_oof(self.frame, self.target)
        self.assertTrue(stat.last_fold_metadata["group_disjoint"])
        self.assertEqual(len(encoded), len(self.frame))
        self.assertFalse(np.any(np.isclose(encoded, np.log1p(self.target))))

    def test_transform_uses_only_prefit_map(self):
        stat = GroupOOFStat(GroupOOFConfig(("property_type", "district"), n_splits=4, min_train_groups=4), "te")
        stat.fit_full(self.frame, self.target)
        unseen = self.frame.iloc[[0]].copy()
        unseen["district"] = "Tây Hồ"
        result = stat.transform(unseen)
        self.assertEqual(result[0], stat.stat_map.global_mean)

    def test_missing_identifiers_are_not_one_group(self):
        frame = pd.DataFrame({
            "raw_title": [None, None, "A room", "A room"],
            "area_m2": [None, None, 20, 20],
            "listing_id": [None, "nan", None, None],
            "source_url": [None, "null", None, None],
        })
        keys = build_group_keys(frame).tolist()
        self.assertNotEqual(keys[0], keys[1])
        self.assertEqual(keys[2], keys[3])
        info = group_identity_metadata(frame)
        self.assertTrue(info["missing_identifiers_are_unique"])

    def test_insufficient_groups_fails_closed(self):
        frame = self.frame.iloc[:3].copy()
        target = self.target[:3]
        stat = GroupOOFStat(GroupOOFConfig(("property_type",), n_splits=5, min_train_groups=5), "te")
        with self.assertRaises(ValueError):
            stat.fit_transform_oof(frame, target)

    def test_serialization_round_trip(self):
        stat = GroupOOFStat(GroupOOFConfig(("property_type", "district"), n_splits=4, min_train_groups=4), "te")
        stat.fit_full(self.frame, self.target)
        restored = GroupOOFStat(stat.config, "te")
        restored.load_state_dict(stat.state_dict())
        self.assertTrue(np.array_equal(stat.transform(self.frame), restored.transform(self.frame)))


if __name__ == "__main__":
    unittest.main()
