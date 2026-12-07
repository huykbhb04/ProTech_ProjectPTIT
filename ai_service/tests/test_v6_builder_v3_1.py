"""Regression tests for V6FeatureBuilderV31 ward verification lifecycle fix."""
from __future__ import annotations

import unittest

import numpy as np
import pandas as pd

from ml.features.v6_builder import V6FeatureBuilder
from ml.features.v6_builder_v3_1 import V6FeatureBuilderV31
from ml.features.v6_group_oof import GroupOOFConfig


class V6BuilderV31Tests(unittest.TestCase):
    def setUp(self) -> None:
        self.frame = pd.DataFrame({
            "property_type": ["Phòng trọ"] * 6,
            "district": ["Đống Đa", "Đống Đa", "Đống Đa", "Tây Hồ", "Tây Hồ", "Hoàn Kiếm"],
            "ward": ["W_TRUSTED", "W_UNVERIFIED_SRC", "W_LOW_CONF", "W_MISSING_FLAG", "W_TRUSTED2", "W_TRUSTED3"],
            "ward_source": ["structured", "text_evidence", "structured", "structured", "structured", "structured"],
            "ward_confidence": [1.0, 1.0, 0.85, 1.0, 1.0, 1.0],
            "is_ward_missing": [0, 0, 0, 1, 0, 0],
            "listing_id": ["a", "b", "c", "d", "e", "f"],
            "area_m2": [20.0, 25.0, 30.0, 35.0, 28.0, 22.0],
            "bedrooms": [1, 1, 1, 2, 1, 1],
        })
        self.target = np.array([4_000_000, 9_500_000, 11_000_000, 8_000_000, 5_500_000, 6_000_000], dtype=float)
        self.oof_cfg = GroupOOFConfig(("property_type", "district"), n_splits=3, min_train_groups=3)

    def test_fit_full_uses_ward_verified_not_raw_ward(self) -> None:
        builder = V6FeatureBuilderV31(profile_id="room", oof_config=self.oof_cfg)
        batch = builder.fit_full(self.frame, self.target)

        # Only W_TRUSTED, W_TRUSTED2, W_TRUSTED3 (plus "unknown") should exist in ward target lookup keys
        te_ward_keys = {str(k) for k in builder.state.target_maps["te_type_dist_ward"].stat_map.lookup.keys()}
        joined = "\n".join(te_ward_keys)
        self.assertIn("W_TRUSTED", joined)
        self.assertIn("W_TRUSTED2", joined)
        self.assertIn("W_TRUSTED3", joined)
        self.assertIn("unknown", joined)
        self.assertNotIn("W_UNVERIFIED_SRC", joined)
        self.assertNotIn("W_LOW_CONF", joined)
        self.assertNotIn("W_MISSING_FLAG", joined)

        # In contrast, fit_full and transform must match on self.frame
        transformed = builder.transform(self.frame)
        pd.testing.assert_frame_equal(batch.frame, transformed.frame)

    def test_all_three_lifecycles_share_same_ward_keys(self) -> None:
        b_oof = V6FeatureBuilderV31(profile_id="room", oof_config=self.oof_cfg)
        b_oof.fit_transform_oof(self.frame, self.target)
        oof_keys = set(b_oof.state.target_maps["te_type_dist_ward"].stat_map.lookup.keys())

        b_full = V6FeatureBuilderV31(profile_id="room", oof_config=self.oof_cfg)
        b_full.fit_full(self.frame, self.target)
        full_keys = set(b_full.state.target_maps["te_type_dist_ward"].stat_map.lookup.keys())

        self.assertEqual(oof_keys, full_keys)

    def test_fingerprint_and_state_dict_compatible_with_v3(self) -> None:
        for profile_id in ("room", "mini_apartment_g1", "apartment", "house"):
            v3 = V6FeatureBuilder(profile_id=profile_id, oof_config=self.oof_cfg)
            v31 = V6FeatureBuilderV31(profile_id=profile_id, oof_config=self.oof_cfg)
            self.assertEqual(v3.fingerprint, v31.fingerprint)

        v31 = V6FeatureBuilderV31(profile_id="room", oof_config=self.oof_cfg)
        v31.fit_full(self.frame, self.target)
        state = v31.state_dict()

        restored_v3 = V6FeatureBuilder(profile_id="room", oof_config=self.oof_cfg)
        restored_v3.load_state_dict(state)
        pd.testing.assert_frame_equal(v31.transform(self.frame).frame, restored_v3.transform(self.frame).frame)


if __name__ == "__main__":
    unittest.main()
