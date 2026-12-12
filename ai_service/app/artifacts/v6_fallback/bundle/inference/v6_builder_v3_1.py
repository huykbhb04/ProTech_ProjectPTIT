"""Versioned V6 feature builder (v3.1) fixing fit_full() ward verification discrepancy.

Foundation v3 (`ml/features/v6_builder.py`) is kept untouched to preserve
protected Phase 2 / 2.1 artifacts. This versioned subclass aligns `fit_full()`
with `fit_transform_oof()` and `transform()` so all three lifecycles use
`deterministic["ward_verified"]` when building target-derived ward statistics.
"""
from __future__ import annotations

from typing import Any, Sequence

import numpy as np
import pandas as pd

from app.artifacts.v6_fallback.bundle.inference.v6_builder import FeatureBatch, V6FeatureBuilder, _BuilderState


BUILDER_LIFECYCLE_VERSION = "v6_builder_v3_1"


class V6FeatureBuilderV31(V6FeatureBuilder):
    """V6FeatureBuilder with consistent `ward_verified` usage in `fit_full()`."""

    lifecycle_version: str = BUILDER_LIFECYCLE_VERSION

    def fit_full(
        self,
        frame: pd.DataFrame,
        target: Sequence[float],
        groups: Sequence[Any] | None = None,
    ) -> FeatureBatch:
        deterministic, provenance = self._deterministic(frame.copy(deep=True))
        self.state = _BuilderState(
            self.contract.version,
            self.profile.profile_id,
            self.fingerprint,
            "full_training_for_inference",
        )
        specs = {
            "te_type_district": ("property_type", "district"),
            "te_type_dist_ward": ("property_type", "district", "ward"),
            "oof_ppm_dist": ("property_type", "district"),
            "oof_ppm_ward": ("property_type", "district", "ward"),
            "prior_price_dist": ("property_type", "district"),
            "prior_price_ward": ("property_type", "district", "ward"),
        }
        target_frame = deterministic.copy()
        # Align with fit_transform_oof() (line 218) and transform() (line 282):
        # use verified ward rather than raw unverified frame["ward"].
        target_frame["ward"] = deterministic.get(
            "ward_verified",
            pd.Series("unknown", index=frame.index),
        )
        for name in self.profile.target_derived_features:
            stat = self._new_map(name, specs[name])
            if name.startswith("oof_ppm") or name.startswith("prior_price"):
                area = pd.to_numeric(frame.get("area_m2"), errors="coerce")
                valid = area.notna() & area.gt(0)
                valid_indices = np.flatnonzero(valid.to_numpy())
                if len(valid_indices) < self.oof_config.min_train_groups:
                    raise ValueError(f"insufficient valid area rows for {name}")
                ppm_target = np.asarray(target, dtype=float) / area.to_numpy(dtype=float)
                stat.fit_full(
                    target_frame.iloc[valid_indices],
                    ppm_target[valid_indices],
                    None if groups is None else np.asarray(groups, dtype=object)[valid_indices],
                )
            else:
                stat.fit_full(target_frame, target, groups)
            self.state.target_maps[name] = stat
            deterministic[name] = stat.transform(target_frame)
        return self._batch(deterministic, provenance, "full_training_for_inference", {})
