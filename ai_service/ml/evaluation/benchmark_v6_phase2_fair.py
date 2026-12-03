"""Isolated, group-aware V6 Phase 2 benchmark.

This script is research-only. It uses the approved V6 foundation builder for every
training partition and writes only to new v6_phase2 research directories.
"""
from __future__ import annotations

import argparse
import csv
import json
import pickle
import statistics
import sys
import time
from pathlib import Path
from typing import Any

SCRIPT_ROOT = Path(__file__).resolve().parents[2]
if str(SCRIPT_ROOT) not in sys.path:
    sys.path.insert(0, str(SCRIPT_ROOT))

import numpy as np
import pandas as pd
from catboost import CatBoostRegressor
from lightgbm import LGBMRegressor
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score, median_absolute_error
from sklearn.model_selection import GroupKFold, GroupShuffleSplit
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from xgboost import XGBRegressor

from ml.features.v6_builder import V6FeatureBuilder
from ml.features.v6_contract import V6_FOUNDATION_CONTRACT
from ml.features.v6_group_oof import GroupOOFConfig, build_group_keys, group_identity_metadata


SEED = 20261126
RUN_ID = "run_20261127_03"
INNER_SPLITS = 3
OUTER_TEST_SIZE = 0.20
MIN_SUBGROUP_N = 20
DATASET_RELATIVE = Path("data/processed/clean_dataset_v6_trusted.csv")
SEGMENTS = {
    "room": ("Phòng trọ", 1262),
    "mini_apartment_g1": ("Căn hộ mini", 532),
    "apartment": ("Căn hộ chung cư", 619),
    "house": ("Nhà nguyên căn", 814),
}
EXPECTED_FINGERPRINTS = {
    "candidate19": "d4393c69d8baa2a9f16545b7390a191e81be0b9a150fd05ba758eefe029e2cd5",
    "room": "8219de73491fac8c9e9154d54e6777d50d3645387f2c5200e8b8fda0db5db9dc",
    "mini_apartment_g1": "690d148afaf29d2849173581f45ad7b12c0bc608d9c401ba6aebfc53f88249ff",
    "apartment": "f2f84262d98dfcc6e9eb620649bd38bf4ed77b7c943e2a4f949139339664ea5b",
    "house": "c8a6997aeec1fbab34395e24829d7c4162472c1aa0eff9a77183e332204a0a83",
}


def json_default(value: Any) -> Any:
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating,)):
        return float(value)
    if isinstance(value, (np.bool_,)):
        return bool(value)
    if isinstance(value, Path):
        return str(value)
    raise TypeError(type(value).__name__)


def metrics(y: np.ndarray, pred: np.ndarray) -> dict[str, Any]:
    y = np.asarray(y, dtype=float)
    pred = np.asarray(pred, dtype=float)
    error = pred - y
    absolute = np.abs(error)
    denominator = np.where(y != 0, np.abs(y), np.nan)
    relative = absolute / denominator
    finite_relative = relative[np.isfinite(relative)]
    return {
        "n": int(len(y)),
        "mae_vnd": float(mean_absolute_error(y, pred)),
        "medae_vnd": float(median_absolute_error(y, pred)),
        "rmse_vnd": float(np.sqrt(mean_squared_error(y, pred))),
        "r2": float(r2_score(y, pred)) if len(y) > 1 and np.unique(y).size > 1 else None,
        "mape_pct": float(np.mean(finite_relative) * 100) if len(finite_relative) else None,
        "mape_denominator": "absolute_actual; zero actual rows excluded",
        "wape_pct": float(absolute.sum() / np.abs(y).sum() * 100) if np.abs(y).sum() else None,
        "bias_vnd": float(np.mean(error)),
        "within_10pct": float(np.mean(relative <= 0.10) * 100),
        "within_20pct": float(np.mean(relative <= 0.20) * 100),
        "within_30pct": float(np.mean(relative <= 0.30) * 100),
        "negative_prediction_count": int(np.sum(pred < 0)),
        "zero_prediction_count": int(np.sum(pred == 0)),
        "nonfinite_prediction_count": int(np.sum(~np.isfinite(pred))),
    }


def validate_contract_and_dataset(root: Path, data: pd.DataFrame) -> dict[str, Any]:
    if V6_FOUNDATION_CONTRACT.version != "v6_foundation_3":
        raise RuntimeError(f"unexpected contract version: {V6_FOUNDATION_CONTRACT.version}")
    fingerprints = {}
    for profile_id, expected in EXPECTED_FINGERPRINTS.items():
        actual = V6_FOUNDATION_CONTRACT.fingerprint(profile_id)
        if actual != expected:
            raise RuntimeError(f"contract fingerprint mismatch for {profile_id}: {actual}")
        fingerprints[profile_id] = actual
    if len(data) != 3227:
        raise RuntimeError(f"unexpected trusted dataset rows: {len(data)}")
    if "price_vnd" not in data.columns:
        raise RuntimeError("price_vnd target is missing")
    segment_counts = {}
    for profile_id, (label, expected_rows) in SEGMENTS.items():
        count = int((data["property_type"].astype(str) == label).sum())
        if count != expected_rows:
            raise RuntimeError(f"unexpected {profile_id} row count: {count} != {expected_rows}")
        segment_counts[profile_id] = count
    required = ["listing_id", "source_url", "raw_title", "area_m2", "district", "ward"]
    missing = [column for column in required if column not in data.columns]
    if missing:
        raise RuntimeError(f"dataset schema missing required identity/source columns: {missing}")
    return {
        "path": str((root / DATASET_RELATIVE).resolve()),
        "rows": int(len(data)),
        "columns": int(len(data.columns)),
        "target": "price_vnd",
        "contract_version": V6_FOUNDATION_CONTRACT.version,
        "fingerprints": fingerprints,
        "segment_counts": segment_counts,
        "no_temporal_claim": True,
    }


def sklearn_preprocessor(categorical: list[str], numerical: list[str], scale: bool) -> ColumnTransformer:
    numeric_steps: list[tuple[str, Any]] = [("imputer", SimpleImputer(strategy="median", add_indicator=True))]
    if scale:
        numeric_steps.append(("scaler", StandardScaler()))
    return ColumnTransformer(
        [
            (
                "categorical",
                Pipeline(
                    [
                        ("imputer", SimpleImputer(strategy="constant", fill_value="unknown")),
                        ("onehot", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
                    ]
                ),
                categorical,
            ),
            ("numeric", Pipeline(numeric_steps), numerical),
        ],
        remainder="drop",
    )


def model_specs(categorical: list[str], numerical: list[str]) -> dict[str, list[dict[str, Any]]]:
    common = {
        "CatBoost": [
            {"iterations": 220, "depth": 6, "learning_rate": 0.05, "l2_leaf_reg": 6},
            {"iterations": 320, "depth": 7, "learning_rate": 0.035, "l2_leaf_reg": 10},
        ],
        "XGBoost": [
            {"n_estimators": 220, "max_depth": 5, "learning_rate": 0.05, "min_child_weight": 5, "subsample": 0.85, "colsample_bytree": 0.85, "reg_lambda": 5},
            {"n_estimators": 320, "max_depth": 7, "learning_rate": 0.035, "min_child_weight": 8, "subsample": 0.85, "colsample_bytree": 0.85, "reg_lambda": 10},
        ],
        "LightGBM": [
            {"n_estimators": 220, "num_leaves": 24, "learning_rate": 0.05, "min_child_samples": 20, "subsample": 0.85, "colsample_bytree": 0.85, "reg_lambda": 5},
            {"n_estimators": 320, "num_leaves": 40, "learning_rate": 0.035, "min_child_samples": 30, "subsample": 0.85, "colsample_bytree": 0.85, "reg_lambda": 10},
        ],
        "RandomForest": [
            {"n_estimators": 220, "max_depth": 14, "min_samples_leaf": 3, "max_features": 0.8},
            {"n_estimators": 320, "max_depth": 20, "min_samples_leaf": 4, "max_features": 0.7},
        ],
        "Ridge": [
            {"alpha": 10.0},
            {"alpha": 30.0},
        ],
    }
    return common


def prepare_frame(frame: pd.DataFrame, categorical: list[str], numerical: list[str]) -> pd.DataFrame:
    out = frame[categorical + numerical].copy()
    for column in categorical:
        out[column] = out[column].fillna("unknown").astype(str)
    for column in numerical:
        out[column] = pd.to_numeric(out[column], errors="coerce")
    return out


def make_model(name: str, config: dict[str, Any], categorical: list[str], numerical: list[str], seed: int) -> Any:
    if name == "CatBoost":
        return CatBoostRegressor(
            **config,
            loss_function="RMSE",
            random_seed=seed,
            verbose=False,
            allow_writing_files=False,
            cat_features=categorical,
            thread_count=-1,
        )
    if name == "XGBoost":
        return Pipeline(
            [
                ("prep", sklearn_preprocessor(categorical, numerical, scale=False)),
                ("model", XGBRegressor(**config, objective="reg:squarederror", random_state=seed, n_jobs=-1, tree_method="hist", verbosity=0)),
            ]
        )
    if name == "LightGBM":
        return Pipeline(
            [
                ("prep", sklearn_preprocessor(categorical, numerical, scale=False)),
                ("model", LGBMRegressor(**config, objective="regression", random_state=seed, n_jobs=-1, verbosity=-1)),
            ]
        )
    if name == "RandomForest":
        return Pipeline(
            [
                ("prep", sklearn_preprocessor(categorical, numerical, scale=False)),
                ("model", RandomForestRegressor(**config, random_state=seed, n_jobs=-1)),
            ]
        )
    if name == "Ridge":
        return Pipeline(
            [
                ("prep", sklearn_preprocessor(categorical, numerical, scale=True)),
                ("model", Ridge(**config)),
            ]
        )
    raise ValueError(name)


def fit_predict(
    model: Any,
    name: str,
    train_x: pd.DataFrame,
    train_y: np.ndarray,
    valid_x: pd.DataFrame,
    categorical: list[str],
    numerical: list[str],
) -> tuple[np.ndarray, float, float]:
    train_x = prepare_frame(train_x, categorical, numerical)
    valid_x = prepare_frame(valid_x, categorical, numerical)
    start = time.perf_counter()
    if name == "CatBoost":
        model.fit(train_x, train_y)
        pred = model.predict(valid_x)
    else:
        model.fit(train_x, train_y)
        pred = model.predict(valid_x)
    elapsed = time.perf_counter() - start
    pred = np.expm1(np.asarray(pred, dtype=float))
    latency_start = time.perf_counter()
    for _ in range(3):
        model.predict(valid_x)
    latency_ms_per_row = (time.perf_counter() - latency_start) / max(3 * len(valid_x), 1) * 1000
    return pred, elapsed, latency_ms_per_row


def build_feature_cache(
    dev_raw: pd.DataFrame,
    y: np.ndarray,
    profile_id: str,
    fold_indices: list[tuple[np.ndarray, np.ndarray]],
    groups: np.ndarray,
) -> list[dict[str, Any]]:
    cache = []
    config = GroupOOFConfig(group_cols=("property_type", "district"), n_splits=5, smoothing=8.0, seed=SEED, min_train_groups=5)
    for fold, (inner_train, inner_valid) in enumerate(fold_indices):
        train_raw = dev_raw.iloc[inner_train].copy()
        valid_raw = dev_raw.iloc[inner_valid].copy()
        train_target = y[inner_train]
        train_groups = groups[inner_train]
        valid_groups = groups[inner_valid]
        if set(train_groups.tolist()) & set(valid_groups.tolist()):
            raise RuntimeError(f"inner group leakage in fold {fold}")
        builder = V6FeatureBuilder(profile_id=profile_id, oof_config=config)
        train_batch = builder.fit_transform_oof(train_raw, train_target, train_groups)
        valid_batch = builder.transform(valid_raw)
        if train_batch.scope != "fold_local_oof" or valid_batch.scope != "prefit_transform":
            raise RuntimeError("unexpected V6 builder lifecycle scope")
        cache.append({
            "fold": fold,
            "train_frame": train_batch.frame,
            "valid_frame": valid_batch.frame,
            "train_target": train_target,
            "valid_target": y[inner_valid],
            "train_groups": train_groups.tolist(),
            "valid_groups": valid_groups.tolist(),
            "builder": builder,
        })
    return cache


def aggregate_trial(records: list[dict[str, Any]]) -> dict[str, Any]:
    numeric = ["mae_vnd", "medae_vnd", "rmse_vnd", "r2", "mape_pct", "wape_pct", "bias_vnd", "within_10pct", "within_20pct", "within_30pct", "training_seconds", "latency_ms_per_row"]
    result = {"segment": records[0]["segment"], "algorithm": records[0]["algorithm"], "trial": records[0]["trial"], "config_json": records[0]["config_json"], "folds": len(records)}
    for field in numeric:
        values = [float(row[field]) for row in records if row[field] is not None and np.isfinite(float(row[field]))]
        result[f"mean_{field}"] = float(np.mean(values)) if values else None
        result[f"std_{field}"] = float(np.std(values)) if values else None
    result["negative_prediction_count"] = int(sum(row["negative_prediction_count"] for row in records))
    result["zero_prediction_count"] = int(sum(row["zero_prediction_count"] for row in records))
    return result


def subgroup_rows(segment: str, algorithm: str, y: np.ndarray, pred: np.ndarray, raw: pd.DataFrame, feature_frame: pd.DataFrame) -> list[dict[str, Any]]:
    work = raw.reset_index(drop=True).copy()
    work["actual_vnd"] = y
    work["predicted_vnd"] = pred
    work["abs_error_vnd"] = np.abs(pred - y)
    work["relative_error"] = np.where(y != 0, np.abs(pred - y) / np.abs(y), np.nan)
    numeric_feature = feature_frame.reset_index(drop=True)
    missing_density = numeric_feature.isna().mean(axis=1).to_numpy(dtype=float).copy()
    missing_density += numeric_feature.astype(str).eq("unknown").mean(axis=1).to_numpy(dtype=float)
    work["missing_density"] = missing_density
    work["direction"] = np.where(pred > y, "overprediction", "underprediction")
    work["price_range"] = pd.cut(y, [-np.inf, 3_000_000, 5_000_000, 8_000_000, 12_000_000, np.inf], labels=["<=3m", "3-5m", "5-8m", "8-12m", ">12m"]).astype(str)
    area = pd.to_numeric(work.get("area_m2"), errors="coerce")
    work["area_range"] = pd.cut(area, [-np.inf, 20, 35, 60, 100, np.inf], labels=["<=20", "20-35", "35-60", "60-100", ">100"]).astype(str)
    work["missing_density_band"] = pd.cut(work["missing_density"], [-0.01, 0.05, 0.20, 0.40, 1.01], labels=["0-5%", "5-20%", "20-40%", ">40%"]).astype(str)
    result = []
    dimensions = ["price_range", "area_range", "district", "ward", "furniture_level", "missing_density_band", "direction"]
    for dimension in dimensions:
        if dimension not in work:
            continue
        grouped = work.groupby(dimension, dropna=False, observed=False)
        for key, group in grouped:
            if len(group) < MIN_SUBGROUP_N:
                continue
            subgroup_metrics = metrics(group["actual_vnd"].to_numpy(), group["predicted_vnd"].to_numpy())
            result.append({"segment": segment, "algorithm": algorithm, "dimension": dimension, "group": str(key), **subgroup_metrics})
    target_low, target_high = np.nanpercentile(y, [1, 99])
    outlier = (y <= target_low) | (y >= target_high)
    if int(outlier.sum()) >= MIN_SUBGROUP_N:
        result.append({"segment": segment, "algorithm": algorithm, "dimension": "outlier_target_tail", "group": "1st_or_99th_percentile", **metrics(y[outlier], pred[outlier])})
    return result


def run(root: Path, output_root: Path) -> dict[str, Any]:
    data_path = root / DATASET_RELATIVE
    data = pd.read_csv(data_path)
    audit = validate_contract_and_dataset(root, data)
    data = data.copy()
    data["__row_id"] = np.arange(len(data), dtype=int)
    y_all = pd.to_numeric(data["price_vnd"], errors="coerce").to_numpy(dtype=float)
    if not np.isfinite(y_all).all() or np.any(y_all < 0):
        raise RuntimeError("target contains invalid values")
    trial_rows: list[dict[str, Any]] = []
    aggregate_rows: list[dict[str, Any]] = []
    final_rows: list[dict[str, Any]] = []
    subgroup_records: list[dict[str, Any]] = []
    split_manifest: dict[str, Any] = {"seed": SEED, "test_size": OUTER_TEST_SIZE, "segments": {}}
    model_selection: dict[str, Any] = {}

    for profile_id, (label, expected_rows) in SEGMENTS.items():
        segment = data.loc[data["property_type"].astype(str).eq(label)].copy()
        segment_indices = segment.index.to_numpy(dtype=int)
        segment_groups = build_group_keys(segment).to_numpy(dtype=object)
        if len(set(segment_groups.tolist())) < INNER_SPLITS + 1:
            raise RuntimeError(f"insufficient groups for {profile_id}")
        splitter = GroupShuffleSplit(n_splits=1, test_size=OUTER_TEST_SIZE, random_state=SEED)
        dev_local, test_local = next(splitter.split(segment, groups=segment_groups))
        dev_indices = segment_indices[dev_local]
        test_indices = segment_indices[test_local]
        dev_groups = segment_groups[dev_local]
        test_groups = segment_groups[test_local]
        if set(dev_groups.tolist()) & set(test_groups.tolist()):
            raise RuntimeError(f"outer group leakage in {profile_id}")
        split_manifest["segments"][profile_id] = {
            "profile_id": profile_id,
            "label": label,
            "rows": expected_rows,
            "dev_rows": int(len(dev_indices)),
            "test_rows": int(len(test_indices)),
            "dev_groups": int(len(set(dev_groups.tolist()))),
            "test_groups": int(len(set(test_groups.tolist()))),
            "group_disjoint": True,
            "group_identity_metadata": group_identity_metadata(segment),
            "assignments": [
                {"row_id": int(data.loc[idx, "__row_id"]), "group_id": str(segment_groups[pos]), "partition": "development" if pos in set(dev_local.tolist()) else "final_test"}
                for pos, idx in enumerate(segment_indices)
            ],
        }
        dev_raw = data.loc[dev_indices].copy()
        test_raw = data.loc[test_indices].copy()
        y_dev = y_all[dev_indices]
        y_test = y_all[test_indices]
        dev_groups_full = build_group_keys(dev_raw).to_numpy(dtype=object)
        inner_splitter = GroupKFold(n_splits=INNER_SPLITS)
        inner_folds = list(inner_splitter.split(dev_raw, y_dev, dev_groups_full))
        feature_cache = build_feature_cache(dev_raw, y_dev, profile_id, inner_folds, dev_groups_full)
        profile = V6_FOUNDATION_CONTRACT.profile(profile_id)
        specs = model_specs(list(profile.categorical_features), list(profile.numerical_features) + list(profile.target_derived_features))
        for algorithm, configs in specs.items():
            for trial_number, config in enumerate(configs, start=1):
                fold_records = []
                for cached in feature_cache:
                    model = make_model(algorithm, config, list(profile.categorical_features), list(profile.numerical_features) + list(profile.target_derived_features), SEED)
                    pred, training_seconds, latency_ms = fit_predict(
                        model,
                        algorithm,
                        cached["train_frame"],
                        np.log1p(cached["train_target"]),
                        cached["valid_frame"],
                        list(profile.categorical_features),
                        list(profile.numerical_features) + list(profile.target_derived_features),
                    )
                    fold_metric = metrics(cached["valid_target"], pred)
                    fold_records.append({"segment": profile_id, "algorithm": algorithm, "trial": trial_number, "config_json": json.dumps(config, sort_keys=True), "fold": cached["fold"], **fold_metric, "training_seconds": training_seconds, "latency_ms_per_row": latency_ms, "feature_count": len(profile.ordered_features), "train_rows": len(cached["train_frame"]), "validation_rows": len(cached["valid_frame"])})
                trial_rows.extend(fold_records)
                aggregate_rows.append(aggregate_trial(fold_records))
        segment_aggregates = [row for row in aggregate_rows if row["segment"] == profile_id]
        best = sorted(segment_aggregates, key=lambda row: (row["mean_mae_vnd"], row["mean_rmse_vnd"], abs(row["mean_bias_vnd"]), row["std_mae_vnd"]))
        best_by_algorithm: dict[str, dict[str, Any]] = {}
        for row in best:
            best_by_algorithm.setdefault(row["algorithm"], row)
        selected_configs = {algorithm: row for algorithm, row in best_by_algorithm.items()}
        final_algorithm_rows = []
        for algorithm, selected in selected_configs.items():
            config = json.loads(selected["config_json"])
            final_builder = V6FeatureBuilder(profile_id=profile_id, oof_config=GroupOOFConfig(group_cols=("property_type", "district"), n_splits=5, smoothing=8.0, seed=SEED, min_train_groups=5))
            dev_batch = final_builder.fit_transform_oof(dev_raw, y_dev, dev_groups_full)
            test_batch = final_builder.transform(test_raw)
            model = make_model(algorithm, config, list(profile.categorical_features), list(profile.numerical_features) + list(profile.target_derived_features), SEED)
            pred, training_seconds, latency_ms = fit_predict(
                model,
                algorithm,
                dev_batch.frame,
                np.log1p(y_dev),
                test_batch.frame,
                list(profile.categorical_features),
                list(profile.numerical_features) + list(profile.target_derived_features),
            )
            final_metric = metrics(y_test, pred)
            serialized_size = len(pickle.dumps(model, protocol=pickle.HIGHEST_PROTOCOL))
            final_record = {"segment": profile_id, "algorithm": algorithm, "selected_trial": int(selected["trial"]), "config_json": json.dumps(config, sort_keys=True), "cv_mean_mae_vnd": selected["mean_mae_vnd"], "cv_std_mae_vnd": selected["std_mae_vnd"], "dev_rows": int(len(dev_raw)), "test_rows": int(len(test_raw)), "feature_count": int(len(profile.ordered_features)), "model_size_bytes": int(serialized_size), "training_seconds": training_seconds, "latency_ms_per_row": latency_ms, **final_metric}
            final_rows.append(final_record)
            final_algorithm_rows.append(final_record)
            subgroup_records.extend(subgroup_rows(profile_id, algorithm, y_test, pred, test_raw, test_batch.frame))
        cv_ranked = sorted(selected_configs.values(), key=lambda row: (row["mean_mae_vnd"], row["mean_rmse_vnd"], abs(row["mean_bias_vnd"]), row["std_mae_vnd"]))
        cv_top = cv_ranked[0]
        cv_second = cv_ranked[1] if len(cv_ranked) > 1 else None
        cv_close = cv_second is not None and cv_top["mean_mae_vnd"] > 0 and (cv_second["mean_mae_vnd"] - cv_top["mean_mae_vnd"]) / cv_top["mean_mae_vnd"] <= 0.01
        if cv_close:
            winner = "NO CLEAR WINNER"
            winner_reason = "top development-CV MAE values are within 1%; final test is confirmation-only"
        else:
            winner = cv_top["algorithm"]
            winner_reason = "lowest development-only grouped-CV MAE; final test is confirmation-only"
        final_ranked = sorted(final_algorithm_rows, key=lambda row: (row["mae_vnd"], row["rmse_vnd"], abs(row["bias_vnd"])))
        model_selection[profile_id] = {"winner": winner, "winner_reason": winner_reason, "development_selection": selected_configs, "final_test_results": final_algorithm_rows, "final_test_rank": [row["algorithm"] for row in final_ranked], "no_test_tuning": True, "multi_seed_stability": "NOT RUN — single reproducible seed 20261126"}
        winner_row = next((row for row in final_algorithm_rows if row["algorithm"] == winner), None) if winner != "NO CLEAR WINNER" else None
        if winner_row is not None:
            artifact_dir = output_root / "models" / "candidates" / "v6_phase2" / RUN_ID
            artifact_dir.mkdir(parents=True, exist_ok=True)
            artifact_path = artifact_dir / f"{profile_id}__{winner.lower()}__v6_foundation_3.pkl"
            if artifact_path.exists():
                raise FileExistsError(f"refusing to overwrite candidate artifact: {artifact_path}")
            winner_config = json.loads(winner_row["config_json"])
            final_builder = V6FeatureBuilder(profile_id=profile_id, oof_config=GroupOOFConfig(group_cols=("property_type", "district"), n_splits=5, smoothing=8.0, seed=SEED, min_train_groups=5))
            dev_batch = final_builder.fit_transform_oof(dev_raw, y_dev, dev_groups_full)
            winner_model = make_model(winner, winner_config, list(profile.categorical_features), list(profile.numerical_features) + list(profile.target_derived_features), SEED)
            winner_model.fit(prepare_frame(dev_batch.frame, list(profile.categorical_features), list(profile.numerical_features) + list(profile.target_derived_features)), np.log1p(y_dev))
            payload = {"model": winner_model, "builder_state": final_builder.state_dict(), "contract_version": V6_FOUNDATION_CONTRACT.version, "profile_id": profile_id, "fingerprint": V6_FOUNDATION_CONTRACT.fingerprint(profile_id), "algorithm": winner, "config": winner_config, "target_transform": "log1p_price_vnd", "research_only": True, "production_ready": False}
            artifact_path.write_bytes(pickle.dumps(payload, protocol=pickle.HIGHEST_PROTOCOL))
            model_selection[profile_id]["artifact"] = str(artifact_path)

    report_root = output_root / "ml" / "reports" / "v6_phase2" / RUN_ID
    report_root.mkdir(parents=True, exist_ok=True)
    (report_root / "V6_PHASE2_SPLIT_MANIFEST.json").write_text(json.dumps(split_manifest, ensure_ascii=False, indent=2, default=json_default), encoding="utf-8")
    (report_root / "V6_PHASE2_TRIAL_RESULTS.json").write_text(json.dumps({"fold_trials": trial_rows, "aggregates": aggregate_rows}, ensure_ascii=False, indent=2, default=json_default), encoding="utf-8")
    with (report_root / "V6_PHASE2_TRIAL_RESULTS.csv").open("w", newline="", encoding="utf-8") as handle:
        fields = sorted({key for row in trial_rows for key in row})
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        writer.writerows(trial_rows)
    (report_root / "V6_PHASE2_FINAL_RESULTS.json").write_text(json.dumps({"audit": audit, "final_results": final_rows, "subgroups": subgroup_records}, ensure_ascii=False, indent=2, default=json_default), encoding="utf-8")
    (report_root / "V6_PHASE2_MODEL_SELECTION.json").write_text(json.dumps(model_selection, ensure_ascii=False, indent=2, default=json_default), encoding="utf-8")
    return {"audit": audit, "trial_rows": len(trial_rows), "aggregate_rows": len(aggregate_rows), "final_rows": len(final_rows), "subgroup_rows": len(subgroup_records), "model_selection": model_selection}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument("--output-root", type=Path, default=None)
    args = parser.parse_args()
    root = args.root.resolve()
    output_root = (args.output_root or root).resolve()
    result = run(root, output_root)
    print(json.dumps({"status": "PASS", "summary": result}, ensure_ascii=False, default=json_default))


if __name__ == "__main__":
    main()
