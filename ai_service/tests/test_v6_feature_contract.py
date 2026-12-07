import copy
import tempfile
import unittest
from pathlib import Path

import numpy as np
import pandas as pd

from ml.features.v6_contract import V6_FOUNDATION_CONTRACT


class V6FeatureContractTests(unittest.TestCase):
    def test_profiles_are_distinct_and_ordered(self):
        profiles = [V6_FOUNDATION_CONTRACT.profile(name) for name in ("room", "mini_apartment_g1", "apartment", "house")]
        self.assertEqual(len({profile.ordered_features for profile in profiles}), 3)
        self.assertEqual(
            V6_FOUNDATION_CONTRACT.profile("room").ordered_features,
            V6_FOUNDATION_CONTRACT.profile("mini_apartment_g1").ordered_features,
        )
        for profile in profiles:
            self.assertEqual(len(profile.ordered_features), len(set(profile.ordered_features)))
            self.assertEqual(set(profile.ordered_features), set(profile.categorical_features) | set(profile.numerical_features) | set(profile.target_derived_features))
            self.assertTrue(profile.target_derived_features)

    def test_fingerprint_changes_when_policy_changes(self):
        original = V6_FOUNDATION_CONTRACT.profile("room")
        altered = copy.deepcopy(original)
        altered = altered.__class__(
            **{**altered.to_dict(), "feature_specs": altered.feature_specs, "missing_policy": "fill_numeric_zero"}
        )
        from ml.features.v6_contract import V6FeatureContract
        changed = V6FeatureContract(V6_FOUNDATION_CONTRACT.version, {"room": altered})
        self.assertNotEqual(V6_FOUNDATION_CONTRACT.fingerprint("room"), changed.fingerprint("room"))

    def test_adjusted_contract_version_and_removed_fields(self):
        self.assertEqual(V6_FOUNDATION_CONTRACT.version, "v6_foundation_3")
        removed = {"has_geo", "project_tier", "project_tier_score", "total_usable_area", "has_real_floors", "is_villa", "is_business_front", "house_class"}
        for profile_id in ("room", "mini_apartment_g1", "apartment", "house"):
            self.assertTrue(removed.isdisjoint(set(V6_FOUNDATION_CONTRACT.profile(profile_id).ordered_features)))
        mini = V6_FOUNDATION_CONTRACT.profile("mini_apartment_g1")
        self.assertEqual(len(mini.ordered_features), 31)
        self.assertNotIn("is_g1_shared", mini.ordered_features)
        self.assertNotIn("is_g1_shared", mini.numerical_features)
        self.assertNotIn("is_g1_shared", mini.derived_features)

    def test_old_contract_fingerprint_is_not_current(self):
        from ml.features.v6_contract import V6FeatureContract
        old_payload = V6_FOUNDATION_CONTRACT.to_dict()
        old_payload["version"] = "v6_foundation_1"
        old_contract = V6FeatureContract.from_dict(old_payload)
        self.assertNotEqual(old_contract.fingerprint("room"), V6_FOUNDATION_CONTRACT.fingerprint("room"))

        payload = V6_FOUNDATION_CONTRACT.to_dict()
        payload["fingerprints"] = {name: V6_FOUNDATION_CONTRACT.fingerprint(name) for name in V6_FOUNDATION_CONTRACT.profiles}
        restored = V6_FOUNDATION_CONTRACT.from_dict(payload)
        self.assertEqual(restored.fingerprint("house"), V6_FOUNDATION_CONTRACT.fingerprint("house"))

    def test_file_serialization_round_trip(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "contract.json"
            V6_FOUNDATION_CONTRACT.serialize(path)
            restored = V6_FOUNDATION_CONTRACT.load(path)
            self.assertEqual(restored.fingerprint("room"), V6_FOUNDATION_CONTRACT.fingerprint("room"))


if __name__ == "__main__":
    unittest.main()
