"""Group-disjoint out-of-fold target statistics for the V6 foundation."""
from __future__ import annotations

from dataclasses import asdict, dataclass
import hashlib
import json
import re
import unicodedata
from typing import Any, Iterable, Mapping, Sequence

import numpy as np
import pandas as pd
from sklearn.model_selection import GroupKFold


_MISSING_ID = {"", "nan", "null", "none", "unknown", "n/a"}


@dataclass(frozen=True)
class GroupIdentity:
    key: str
    source: str
    collision_risk: str


def _clean_identity(value: Any) -> str:
    if value is None:
        return ""
    try:
        if pd.isna(value):
            return ""
    except (TypeError, ValueError):
        pass
    text = str(value).strip()
    if text.lower() in _MISSING_ID:
        return ""
    return text


def _normalize_title(value: Any) -> str:
    text = _clean_identity(value).lower()
    text = unicodedata.normalize("NFKD", text)
    text = "".join(char for char in text if not unicodedata.combining(char))
    return re.sub(r"[^a-z0-9]+", " ", text).strip()


def identity_records(frame: pd.DataFrame) -> list[GroupIdentity]:
    records: list[GroupIdentity] = []
    for position, (_, row) in enumerate(frame.iterrows()):
        listing_id = _clean_identity(row.get("listing_id"))
        if listing_id:
            records.append(GroupIdentity(f"listing:{listing_id}", "listing_id", "low"))
            continue
        source_url = _clean_identity(row.get("source_url"))
        if source_url:
            records.append(GroupIdentity(f"url:{source_url}", "source_url", "low"))
            continue
        title = _normalize_title(row.get("raw_title"))
        area = pd.to_numeric(pd.Series([row.get("area_m2")]), errors="coerce").iloc[0]
        if title and pd.notna(area):
            records.append(GroupIdentity(f"title_area:{title}|{float(area):.1f}", "title_area", "medium"))
        else:
            records.append(GroupIdentity(f"row:{position}", "row_unique", "high"))
    return records


def build_group_keys(frame: pd.DataFrame) -> pd.Series:
    """Return deterministic group keys and never merge missing identifiers."""
    return pd.Series([record.key for record in identity_records(frame)], index=frame.index, dtype="object")


def group_identity_metadata(frame: pd.DataFrame) -> dict[str, Any]:
    records = identity_records(frame)
    counts = pd.Series([record.source for record in records]).value_counts().to_dict()
    keys = [record.key for record in records]
    duplicate_groups = int(len(keys) - len(set(keys)))
    return {
        "rows": len(records),
        "unique_groups": len(set(keys)),
        "duplicate_groups": duplicate_groups,
        "sources": {str(key): int(value) for key, value in counts.items()},
        "missing_identifiers_are_unique": True,
    }


@dataclass(frozen=True)
class GroupOOFConfig:
    group_cols: tuple[str, ...]
    n_splits: int = 5
    smoothing: float = 8.0
    seed: int = 42
    target_transform: str = "log1p"
    statistic: str = "mean"
    min_train_groups: int = 5
    allow_fold_reduction: bool = False

    def __post_init__(self) -> None:
        if not self.group_cols:
            raise ValueError("group_cols must not be empty")
        if self.n_splits < 2 or self.min_train_groups < 2:
            raise ValueError("group-aware OOF requires at least two groups/folds")
        if self.smoothing < 0:
            raise ValueError("smoothing must be non-negative")
        if self.target_transform not in {"log1p", "identity"}:
            raise ValueError("unsupported target transform")
        if self.statistic != "mean":
            raise ValueError("only mean target statistics are supported")


@dataclass
class GroupStatMap:
    config: GroupOOFConfig
    global_mean: float
    lookup: dict[str, float]
    fitted_groups: int
    fitted_rows: int
    scope: str
    group_key_policy: str = "||-joined normalized values; missing values use unknown token"
    feature_name: str = "target_stat"

    def _transform_target(self, target: Sequence[float]) -> np.ndarray:
        values = pd.to_numeric(pd.Series(target), errors="coerce").to_numpy(dtype=float)
        if self.config.target_transform == "log1p":
            if np.any(values < 0):
                raise ValueError("log1p target cannot contain negative values")
            return np.log1p(values)
        return values

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data["config"] = asdict(self.config)
        return data

    @classmethod
    def from_dict(cls, payload: Mapping[str, Any]) -> "GroupStatMap":
        data = dict(payload)
        data["config"] = GroupOOFConfig(**data["config"])
        data["lookup"] = {str(k): float(v) for k, v in data["lookup"].items()}
        return cls(**data)

    def dumps(self) -> str:
        return json.dumps(self.to_dict(), ensure_ascii=False, sort_keys=True, separators=(",", ":"))

    @classmethod
    def loads(cls, value: str) -> "GroupStatMap":
        return cls.from_dict(json.loads(value))

    @property
    def fingerprint(self) -> str:
        return hashlib.sha256(self.dumps().encode("utf-8")).hexdigest()

    def transform(self, frame: pd.DataFrame) -> np.ndarray:
        keys = _stat_keys(frame, self.config.group_cols)
        return np.asarray([self.lookup.get(key, self.global_mean) for key in keys], dtype=float)



def _stat_keys(frame: pd.DataFrame, group_cols: Iterable[str]) -> list[str]:
    parts = []
    for column in group_cols:
        if column in frame:
            values = frame[column].where(frame[column].notna(), "unknown").astype(str)
            values = values.replace({"": "unknown", "nan": "unknown", "None": "unknown"})
        else:
            values = pd.Series("unknown", index=frame.index)
        parts.append(values)
    return pd.concat(parts, axis=1).agg("||".join, axis=1).tolist()


def _smoothed_map(keys: Sequence[str], values: np.ndarray, global_mean: float, smoothing: float) -> dict[str, float]:
    table = pd.DataFrame({"key": list(keys), "value": values}).groupby("key")["value"].agg(["mean", "count"])
    smoothed = (table["mean"] * table["count"] + global_mean * smoothing) / (table["count"] + smoothing)
    return {str(key): float(value) for key, value in smoothed.items()}


class GroupOOFStat:
    """One leakage-safe target statistic with explicit OOF/full-map lifecycles."""

    def __init__(self, config: GroupOOFConfig, feature_name: str = "target_stat") -> None:
        self.config = config
        self.feature_name = feature_name
        self.stat_map: GroupStatMap | None = None
        self.last_fold_metadata: dict[str, Any] = {}

    def _target_values(self, target: Sequence[float]) -> np.ndarray:
        values = pd.to_numeric(pd.Series(target), errors="coerce").to_numpy(dtype=float)
        if len(values) == 0 or not np.isfinite(values).all():
            raise ValueError("target must contain finite numeric values")
        if self.config.target_transform == "log1p":
            if np.any(values < 0):
                raise ValueError("log1p target cannot contain negative values")
            return np.log1p(values)
        return values

    @staticmethod
    def _groups(groups: Sequence[Any] | None, frame: pd.DataFrame) -> np.ndarray:
        if groups is None:
            return build_group_keys(frame).to_numpy(dtype=object)
        values = np.asarray(groups, dtype=object)
        if len(values) != len(frame):
            raise ValueError("groups and frame must have equal length")
        normalized = []
        for position, value in enumerate(values):
            text = _clean_identity(value)
            normalized.append(text or f"row:{position}")
        return np.asarray(normalized, dtype=object)

    def _validate_groups(self, groups: np.ndarray) -> int:
        distinct = len(set(groups.tolist()))
        if distinct < self.config.min_train_groups:
            raise ValueError(
                f"insufficient groups: {distinct} < required {self.config.min_train_groups}; "
                "row-level KFold fallback is disabled"
            )
        if distinct < self.config.n_splits and not self.config.allow_fold_reduction:
            raise ValueError(
                f"insufficient groups for {self.config.n_splits} folds: {distinct}; "
                "row-level KFold fallback is disabled"
            )
        return min(distinct, self.config.n_splits)

    def _fit_map(self, frame: pd.DataFrame, values: np.ndarray, scope: str, groups: np.ndarray) -> GroupStatMap:
        keys = _stat_keys(frame, self.config.group_cols)
        global_mean = float(np.mean(values))
        lookup = _smoothed_map(keys, values, global_mean, self.config.smoothing)
        return GroupStatMap(
            config=self.config,
            global_mean=global_mean,
            lookup=lookup,
            fitted_groups=len(set(groups.tolist())),
            fitted_rows=len(frame),
            scope=scope,
            feature_name=self.feature_name,
        )

    def fit_transform_oof(
        self,
        frame: pd.DataFrame,
        target: Sequence[float],
        groups: Sequence[Any] | None = None,
    ) -> np.ndarray:
        if len(frame) != len(target):
            raise ValueError("frame and target must have equal length")
        values = self._target_values(target)
        group_values = self._groups(groups, frame)
        n_splits = self._validate_groups(group_values)
        splitter = GroupKFold(n_splits=n_splits)
        output = np.empty(len(frame), dtype=float)
        fold_records = []
        for fold, (train_idx, valid_idx) in enumerate(splitter.split(frame, values, group_values)):
            train_groups = set(group_values[train_idx].tolist())
            valid_groups = set(group_values[valid_idx].tolist())
            if train_groups & valid_groups:
                raise AssertionError("group overlap detected between OOF folds")
            fold_map = self._fit_map(frame.iloc[train_idx], values[train_idx], "fold_train", group_values[train_idx])
            valid_keys = _stat_keys(frame.iloc[valid_idx], self.config.group_cols)
            output[valid_idx] = np.asarray(
                [fold_map.lookup.get(key, fold_map.global_mean) for key in valid_keys], dtype=float
            )
            fold_records.append({"fold": fold, "train_rows": len(train_idx), "valid_rows": len(valid_idx), "train_groups": len(train_groups)})
        self.last_fold_metadata = {
            "n_splits": n_splits,
            "requested_splits": self.config.n_splits,
            "seed": self.config.seed,
            "folds": fold_records,
            "group_disjoint": True,
            "scope": "fold_local_oof",
        }
        self.stat_map = self._fit_map(frame, values, "full_training_for_transform", group_values)
        return output

    def fit_full(
        self,
        frame: pd.DataFrame,
        target: Sequence[float],
        groups: Sequence[Any] | None = None,
    ) -> GroupStatMap:
        if len(frame) != len(target):
            raise ValueError("frame and target must have equal length")
        values = self._target_values(target)
        group_values = self._groups(groups, frame)
        self._validate_groups(group_values)
        self.stat_map = self._fit_map(frame, values, "full_training_for_inference", group_values)
        self.last_fold_metadata = {"scope": "full_training_for_inference", "group_disjoint": True}
        return self.stat_map

    def transform(self, frame: pd.DataFrame) -> np.ndarray:
        if self.stat_map is None:
            raise RuntimeError("fit_full or fit_transform_oof must run before transform")
        return self.stat_map.transform(frame)

    def state_dict(self) -> dict[str, Any]:
        if self.stat_map is None:
            raise RuntimeError("no fitted map")
        return {"stat_map": self.stat_map.to_dict(), "fold_metadata": self.last_fold_metadata}

    def load_state_dict(self, state: Mapping[str, Any]) -> None:
        self.stat_map = GroupStatMap.from_dict(state["stat_map"])
        self.last_fold_metadata = dict(state.get("fold_metadata", {}))
