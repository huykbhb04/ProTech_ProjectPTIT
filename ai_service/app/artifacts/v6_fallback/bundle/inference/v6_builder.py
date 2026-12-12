"""Reusable V6 feature builder with explicit training/inference lifecycles."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Mapping, Sequence

import numpy as np
import pandas as pd

from app.artifacts.v6_fallback.bundle.inference.v6_contract import FeatureProfile, V6FeatureContract, V6_FOUNDATION_CONTRACT
from app.artifacts.v6_fallback.bundle.inference.v6_group_oof import GroupOOFConfig, GroupOOFStat, build_group_keys, group_identity_metadata


AMENITY_FIELDS = (
    "has_ac", "has_water_heater", "has_parking", "has_wifi", "has_elevator",
    "has_balcony", "has_private_bathroom", "has_fingerprint", "has_loft",
    "free_hours", "has_washing_machine", "has_fridge",
)


@dataclass
class FeatureBatch:
    frame: pd.DataFrame
    feature_names: tuple[str, ...]
    categorical_features: tuple[str, ...]
    provenance: pd.DataFrame
    fallback_counts: dict[str, int]
    contract_version: str
    profile_id: str
    contract_fingerprint: str
    scope: str


@dataclass
class _BuilderState:
    contract_version: str
    profile_id: str
    contract_fingerprint: str
    scope: str
    target_maps: dict[str, GroupOOFStat] = field(default_factory=dict)


class V6FeatureBuilder:
    """Build deterministic features and price-derived maps without V5 defaults."""

    def __init__(
        self,
        contract: V6FeatureContract = V6_FOUNDATION_CONTRACT,
        profile_id: str = "candidate19",
        oof_config: GroupOOFConfig | None = None,
    ) -> None:
        self.contract = contract
        self.profile: FeatureProfile = contract.profile(profile_id)
        self.oof_config = oof_config or GroupOOFConfig(
            group_cols=("property_type", "district"),
            n_splits=5,
            smoothing=8.0,
            min_train_groups=5,
        )
        self.state: _BuilderState | None = None

    @property
    def fingerprint(self) -> str:
        return self.contract.fingerprint(self.profile.profile_id)

    def _categorical(self, frame: pd.DataFrame, name: str) -> pd.Series:
        if name not in frame:
            return pd.Series("unknown", index=frame.index, dtype="object")
        values = frame[name].copy()
        missing = values.isna() | values.astype(str).str.strip().str.lower().isin({"", "nan", "none", "null", "unknown"})
        values = values.astype("object")
        values.loc[missing] = "unknown"
        return values.astype(str)

    def _numeric(self, frame: pd.DataFrame, name: str) -> pd.Series:
        if name not in frame:
            return pd.Series(np.nan, index=frame.index, dtype="float64")
        return pd.to_numeric(frame[name], errors="coerce").astype("float64")

    def _ward_verified(self, frame: pd.DataFrame) -> pd.Series:
        ward = frame.get("ward", pd.Series(np.nan, index=frame.index))
        source = frame.get("ward_source", pd.Series("unknown", index=frame.index)).astype(str).str.strip().str.lower()
        confidence = pd.to_numeric(frame.get("ward_confidence", pd.Series(np.nan, index=frame.index)), errors="coerce")
        missing_flag = pd.to_numeric(frame.get("is_ward_missing", pd.Series(1, index=frame.index)), errors="coerce")
        ward_missing = ward.isna() | ward.astype(str).str.strip().str.lower().isin({"", "nan", "none", "null", "unknown"})
        accepted = (
            ~ward_missing
            & ward.astype(str).str.strip().ne("")
            & source.eq("structured")
            & confidence.ge(1.0)
            & missing_flag.eq(0)
        )
        result = pd.Series("unknown", index=frame.index, dtype="object")
        result.loc[accepted] = ward.loc[accepted].astype(str)
        return result

    def _provenance_source(self, frame: pd.DataFrame, name: str) -> pd.Series:
        if name == "ward_verified":
            return frame.get("ward_source", pd.Series("unknown", index=frame.index)).astype(str)
        column = f"{name}_source"
        return frame[column].astype(str) if column in frame else pd.Series("unknown", index=frame.index)

    def _provenance_confidence(self, frame: pd.DataFrame, name: str) -> pd.Series:
        if name == "ward_verified":
            return pd.to_numeric(frame.get("ward_confidence", pd.Series(0.0, index=frame.index)), errors="coerce").fillna(0.0)
        column = f"{name}_confidence"
        return pd.to_numeric(frame[column], errors="coerce") if column in frame else pd.Series(0.0, index=frame.index)

    def _provenance_state(self, frame: pd.DataFrame, output: pd.DataFrame, name: str) -> pd.Series:
        if name == "ward_verified":
            accepted = output[name].astype(str).ne("unknown")
            ward = frame.get("ward", pd.Series(np.nan, index=frame.index))
            ward_missing = (
                ward.isna()
                | ward.astype(str).str.strip().str.lower().isin({"", "nan", "none", "null", "unknown"})
                | pd.to_numeric(frame.get("is_ward_missing", pd.Series(1, index=frame.index)), errors="coerce").eq(1)
            )
            return pd.Series(np.where(accepted, "observed", np.where(ward_missing, "missing", "unknown")), index=frame.index)
        column = f"{name}_state"
        if column in frame:
            return frame[column].astype(str)
        values = output[name] if name in output else pd.Series(np.nan, index=frame.index)
        return pd.Series(np.where(values.isna(), "missing", "observed"), index=frame.index)

    def _provenance(self, frame: pd.DataFrame, output: pd.DataFrame) -> pd.DataFrame:
        provenance = pd.DataFrame(index=frame.index)
        for name in self.profile.ordered_features:
            provenance[f"{name}_source"] = self._provenance_source(frame, name)
            provenance[f"{name}_confidence"] = self._provenance_confidence(frame, name)
            provenance[f"{name}_state"] = self._provenance_state(frame, output, name)
        return provenance

    def _deterministic(self, frame: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
        output = pd.DataFrame(index=frame.index)
        for name in self.profile.categorical_features:
            if name == "ward_verified":
                output[name] = self._ward_verified(frame)
            else:
                output[name] = self._categorical(frame, name)
        for name in self.profile.numerical_features:
            if name == "amenity_score":
                amenity = pd.concat([self._numeric(frame, col) for col in AMENITY_FIELDS], axis=1)
                output[name] = amenity.sum(axis=1, min_count=1)
            elif name == "area_per_bedroom":
                area = self._numeric(frame, "area_m2")
                bedrooms = self._numeric(frame, "bedrooms")
                output[name] = area / bedrooms.replace(0, np.nan)
            elif name == "log_area":
                output[name] = np.log1p(self._numeric(frame, "area_m2"))
            elif name == "has_geo":
                geo_cols = [column for column in ("district_lat", "district_lon", "ward_lat", "ward_lon") if column in frame]
                output[name] = frame[geo_cols].notna().any(axis=1).astype(float) if geo_cols else 0.0
            elif name == "project_tier_score":
                output[name] = self._numeric(frame, "project_tier_score")
            else:
                output[name] = self._numeric(frame, name) if name not in output else output[name]
        return output, self._provenance(frame, output)

    def _new_map(self, name: str, group_cols: tuple[str, ...]) -> GroupOOFStat:
        config = GroupOOFConfig(
            group_cols=group_cols,
            n_splits=self.oof_config.n_splits,
            smoothing=self.oof_config.smoothing,
            seed=self.oof_config.seed,
            target_transform="log1p",
            statistic="mean",
            min_train_groups=self.oof_config.min_train_groups,
            allow_fold_reduction=self.oof_config.allow_fold_reduction,
        )
        return GroupOOFStat(config, feature_name=name)

    def _target_features(
        self,
        frame: pd.DataFrame,
        target: Sequence[float] | None,
        groups: Sequence[Any] | None,
        scope: str,
    ) -> tuple[pd.DataFrame, dict[str, int]]:
        target_columns = self.profile.target_derived_features
        output = pd.DataFrame(index=frame.index)
        fallbacks: dict[str, int] = {}
        if not target_columns:
            return output, fallbacks
        if self.state is None or not self.state.target_maps:
            raise RuntimeError("target-derived features require fitted OOF/full state")
        if scope == "oof":
            if target is None:
                raise ValueError("OOF target features require target values")
            for name, stat in self.state.target_maps.items():
                output[name] = stat.fit_transform_oof(frame, target, groups)
        else:
            for name, stat in self.state.target_maps.items():
                values = stat.transform(frame)
                output[name] = values
                fallbacks[name] = int(np.sum(~_stat_keys_present(stat, frame)))
        return output, fallbacks

    def fit_transform_oof(
        self,
        frame: pd.DataFrame,
        target: Sequence[float],
        groups: Sequence[Any] | None = None,
    ) -> FeatureBatch:
        deterministic, provenance = self._deterministic(frame.copy(deep=True))
        if self.profile.target_derived_features:
            self.state = _BuilderState(self.contract.version, self.profile.profile_id, self.fingerprint, "oof")
            specs = {
                "te_type_district": ("property_type", "district"),
                "te_type_dist_ward": ("property_type", "district", "ward"),
                "oof_ppm_dist": ("property_type", "district"),
                "oof_ppm_ward": ("property_type", "district", "ward"),
                "prior_price_dist": ("property_type", "district"),
                "prior_price_ward": ("property_type", "district", "ward"),
            }
            for name in self.profile.target_derived_features:
                self.state.target_maps[name] = self._new_map(name, specs[name])
            target_frame = deterministic.copy()
            target_frame["ward"] = deterministic.get("ward_verified", pd.Series("unknown", index=frame.index))
            for name, stat in self.state.target_maps.items():
                if name.startswith("oof_ppm") or name.startswith("prior_price"):
                    area = pd.to_numeric(frame.get("area_m2"), errors="coerce")
                    valid = area.notna() & area.gt(0)
                    values = np.full(len(frame), np.nan, dtype=float)
                    valid_indices = np.flatnonzero(valid.to_numpy())
                    if len(valid_indices) >= self.oof_config.min_train_groups:
                        ppm_target = np.asarray(target, dtype=float) / area.to_numpy(dtype=float)
                        values[valid_indices] = stat.fit_transform_oof(
                            target_frame.iloc[valid_indices], ppm_target[valid_indices],
                            None if groups is None else np.asarray(groups, dtype=object)[valid_indices],
                        )
                else:
                    values = stat.fit_transform_oof(target_frame, target, groups)
                deterministic[name] = values
        return self._batch(deterministic, provenance, "fold_local_oof", {})

    def fit_full(
        self,
        frame: pd.DataFrame,
        target: Sequence[float],
        groups: Sequence[Any] | None = None,
    ) -> FeatureBatch:
        deterministic, provenance = self._deterministic(frame.copy(deep=True))
        self.state = _BuilderState(self.contract.version, self.profile.profile_id, self.fingerprint, "full_training_for_inference")
        specs = {
            "te_type_district": ("property_type", "district"),
            "te_type_dist_ward": ("property_type", "district", "ward"),
            "oof_ppm_dist": ("property_type", "district"),
            "oof_ppm_ward": ("property_type", "district", "ward"),
            "prior_price_dist": ("property_type", "district"),
            "prior_price_ward": ("property_type", "district", "ward"),
        }
        target_frame = deterministic.copy()
        target_frame["ward"] = frame["ward"] if "ward" in frame else "unknown"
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
                    target_frame.iloc[valid_indices], ppm_target[valid_indices],
                    None if groups is None else np.asarray(groups, dtype=object)[valid_indices],
                )
            else:
                stat.fit_full(target_frame, target, groups)
            self.state.target_maps[name] = stat
            deterministic[name] = stat.transform(target_frame)
        return self._batch(deterministic, provenance, "full_training_for_inference", {})

    def transform(self, frame: pd.DataFrame) -> FeatureBatch:
        if self.state is None:
            raise RuntimeError("fit_transform_oof or fit_full must run before transform")
        if self.state.contract_fingerprint != self.fingerprint:
            raise ValueError("builder state does not match the current contract fingerprint")
        deterministic, provenance = self._deterministic(frame.copy(deep=True))
        fallbacks: dict[str, int] = {}
        if self.profile.target_derived_features:
            target_frame = deterministic.copy()
            target_frame["ward"] = deterministic.get("ward_verified", pd.Series("unknown", index=frame.index))
            for name, stat in self.state.target_maps.items():
                source = target_frame
                if name.startswith("oof_ppm") or name.startswith("prior_price"):
                    area = pd.to_numeric(frame.get("area_m2"), errors="coerce")
                    values = stat.transform(source)
                    values[~(area.notna() & area.gt(0)).to_numpy()] = np.nan
                else:
                    values = stat.transform(source)
                deterministic[name] = values
                fallbacks[name] = int(np.sum(values == stat.stat_map.global_mean))
        return self._batch(deterministic, provenance, "prefit_transform", fallbacks)

    def _batch(self, values: pd.DataFrame, provenance: pd.DataFrame, scope: str, fallbacks: dict[str, int]) -> FeatureBatch:
        values = values.reindex(columns=self.profile.ordered_features)
        return FeatureBatch(
            frame=values,
            feature_names=self.profile.ordered_features,
            categorical_features=self.profile.categorical_features,
            provenance=provenance,
            fallback_counts=fallbacks,
            contract_version=self.contract.version,
            profile_id=self.profile.profile_id,
            contract_fingerprint=self.fingerprint,
            scope=scope,
        )

    def state_dict(self) -> dict[str, Any]:
        if self.state is None:
            raise RuntimeError("builder is not fitted")
        return {
            "contract_version": self.state.contract_version,
            "profile_id": self.state.profile_id,
            "contract_fingerprint": self.state.contract_fingerprint,
            "scope": self.state.scope,
            "group_identity": group_identity_metadata(pd.DataFrame()),
            "target_maps": {name: stat.state_dict() for name, stat in self.state.target_maps.items()},
        }

    def load_state_dict(self, state: Mapping[str, Any]) -> None:
        self.contract.assert_compatible(self.profile.profile_id, str(state["contract_fingerprint"]))
        if state["profile_id"] != self.profile.profile_id:
            raise ValueError("builder state profile mismatch")
        restored = _BuilderState(
            str(state["contract_version"]),
            str(state["profile_id"]),
            str(state["contract_fingerprint"]),
            str(state["scope"]),
        )
        for name, raw in state.get("target_maps", {}).items():
            stat = self._new_map(name, tuple(raw["stat_map"]["config"]["group_cols"]))
            stat.load_state_dict(raw)
            restored.target_maps[name] = stat
        self.state = restored


def _stat_keys_present(stat: GroupOOFStat, frame: pd.DataFrame) -> np.ndarray:
    if stat.stat_map is None:
        return np.zeros(len(frame), dtype=bool)
    from app.artifacts.v6_fallback.bundle.inference.v6_group_oof import _stat_keys
    keys = _stat_keys(frame, stat.config.group_cols)
    return np.asarray([key in stat.stat_map.lookup for key in keys], dtype=bool)
