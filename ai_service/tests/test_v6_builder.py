import unittest

import numpy as np
import pandas as pd

from ml.features.v6_builder import V6FeatureBuilder
from ml.features.v6_group_oof import GroupOOFConfig


class V6BuilderTests(unittest.TestCase):
    def setUp(self):
        self.frame = pd.DataFrame({
            "property_type": ["Phòng trọ", None, "Phòng trọ", "Phòng trọ", "Phòng trọ"],
            "district": ["Đống Đa", "nan", "Đống Đa", "Tây Hồ", "Hoàn Kiếm"],
            "ward": ["W1", "W2", "W1", "W3", "W4"],
            "listing_id": ["a", "b", "c", "d", "e"],
            "area_m2": [20, 25, 30, 35, None],
            "bedrooms": [1, None, 1, 2, 1],
            "has_ac": [1, None, 0, 1, None],
            "has_wifi": [1, None, 1, 0, None],
        })
        self.target = np.array([5_000_000, 6_000_000, 7_000_000, 8_000_000, 9_000_000], dtype=float)

    def test_candidate_profile_preserves_unknown_and_nan(self):
        builder = V6FeatureBuilder(profile_id="candidate19")
        batch = builder.fit_transform_oof(self.frame, self.target)
        self.assertEqual(batch.feature_names, builder.profile.ordered_features)
        self.assertEqual(batch.frame.loc[1, "property_type"], "unknown")
        self.assertTrue(np.isnan(batch.frame.loc[4, "area_m2"]))
        self.assertTrue(np.isnan(batch.frame.loc[1, "bedrooms"]))

    def test_full_map_transform_is_deterministic_and_ordered(self):
        builder = V6FeatureBuilder(profile_id="room", oof_config=GroupOOFConfig(("property_type", "district"), n_splits=4, min_train_groups=4))
        builder.fit_full(self.frame, self.target)
        first = builder.transform(self.frame)
        second = builder.transform(self.frame)
        self.assertEqual(tuple(first.frame.columns), builder.profile.ordered_features)
        pd.testing.assert_frame_equal(first.frame, second.frame)
        self.assertEqual(first.scope, "prefit_transform")

    def test_oof_and_full_map_are_distinct_lifecycles(self):
        oof_builder = V6FeatureBuilder(profile_id="room", oof_config=GroupOOFConfig(("property_type", "district"), n_splits=4, min_train_groups=4))
        oof = oof_builder.fit_transform_oof(self.frame, self.target)
        full_builder = V6FeatureBuilder(profile_id="room", oof_config=GroupOOFConfig(("property_type", "district"), n_splits=4, min_train_groups=4))
        full_builder.fit_full(self.frame, self.target)
        full = full_builder.transform(self.frame)
        self.assertEqual(oof.scope, "fold_local_oof")
        self.assertEqual(full.scope, "prefit_transform")
        self.assertTrue(any(not np.isclose(a, b) for a, b in zip(oof.frame["te_type_district"], full.frame["te_type_district"])))

    def test_state_round_trip(self):
        builder = V6FeatureBuilder(profile_id="room", oof_config=GroupOOFConfig(("property_type", "district"), n_splits=4, min_train_groups=4))
        builder.fit_full(self.frame, self.target)
        state = builder.state_dict()
        restored = V6FeatureBuilder(profile_id="room")
        restored.load_state_dict(state)
        pd.testing.assert_frame_equal(builder.transform(self.frame).frame, restored.transform(self.frame).frame)

    def test_ward_provenance_accepts_only_trusted_structured_values(self):
        frame = self.frame.copy()
        frame["ward"] = ["W1", "W2", "W3", "W4", "W5"]
        frame["ward_source"] = ["structured", "structured", "text_evidence", "structured", "structured"]
        frame["ward_confidence"] = [1.0, 0.9, 1.0, 1.0, 1.0]
        frame["is_ward_missing"] = [0, 0, 0, 1, 0]
        builder = V6FeatureBuilder(profile_id="room")
        batch = builder.fit_transform_oof(frame, self.target)
        self.assertEqual(batch.frame["ward_verified"].tolist(), ["W1", "unknown", "unknown", "unknown", "W5"])
        self.assertEqual(batch.provenance["ward_verified_source"].tolist(), ["structured", "structured", "text_evidence", "structured", "structured"])
        self.assertEqual(batch.provenance["ward_verified_state"].tolist(), ["observed", "unknown", "unknown", "missing", "observed"])

    def test_ward_missing_and_invalid_values_remain_unknown(self):
        frame = self.frame.copy()
        frame["ward"] = [None, "unknown", "W3", "W4", "W5"]
        frame["ward_source"] = ["structured", "structured", "structured", "unknown", "structured"]
        frame["ward_confidence"] = [1.0, 1.0, 1.0, 1.0, 0.0]
        frame["is_ward_missing"] = [1, 0, 0, 0, 0]
        builder = V6FeatureBuilder(profile_id="room")
        batch = builder.fit_transform_oof(frame, self.target)
        self.assertEqual(batch.frame["ward_verified"].tolist(), ["unknown", "unknown", "W3", "unknown", "unknown"])
        self.assertEqual(batch.provenance["ward_verified_state"].tolist(), ["missing", "missing", "observed", "unknown", "unknown"])

    def test_reduced_profiles_have_no_unsupported_fields(self):
        expected_absent = {
            "room": {"has_geo"},
            "mini_apartment_g1": {"has_geo", "is_g1_shared"},
            "apartment": {"has_geo", "project_tier", "project_tier_score"},
            "house": {"has_geo", "total_usable_area", "has_real_floors", "is_villa", "is_business_front", "house_class"},
        }
        for profile_id, absent in expected_absent.items():
            profile = V6FeatureBuilder(profile_id=profile_id).profile
            self.assertTrue(absent.isdisjoint(profile.ordered_features), profile_id)

    def test_reduced_profiles_preserve_exact_order(self):
        for profile_id in ("room", "mini_apartment_g1", "apartment", "house"):
            builder = V6FeatureBuilder(profile_id=profile_id)
            deterministic, _ = builder._deterministic(self.frame)
            self.assertEqual(tuple(deterministic.reindex(columns=builder.profile.ordered_features).columns), builder.profile.ordered_features)
            self.assertNotIn("is_g1_shared", builder.profile.ordered_features)

    def test_profile_metadata_does_not_enter_feature_matrix(self):
        builder = V6FeatureBuilder(profile_id="mini_apartment_g1")
        batch = builder.fit_transform_oof(self.frame, self.target)
        self.assertNotIn("is_g1_shared", batch.frame.columns)
        self.assertEqual(batch.feature_names, builder.profile.ordered_features)

    def test_builder_does_not_mutate_input(self):
        original = self.frame.copy(deep=True)
        builder = V6FeatureBuilder(profile_id="candidate19")
        builder.fit_transform_oof(self.frame, self.target)
        pd.testing.assert_frame_equal(self.frame, original)


if __name__ == "__main__":
    unittest.main()
