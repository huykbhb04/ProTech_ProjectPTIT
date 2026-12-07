"""Phase 4 XGBoost multi-seed implementation-only benchmark.

This module intentionally does not execute at import time. Run main() explicitly
when Phase 4 benchmarking is approved. It uses only the approved V6 development
partitions and never reads final-test targets.
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.model_selection import GroupKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder
from xgboost import XGBRegressor

ROOT = Path(__file__).resolve().parents[3]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from ml.features.v6_builder_v3_1 import V6FeatureBuilderV31
from ml.features.v6_contract import V6_FOUNDATION_CONTRACT
from ml.features.v6_group_oof import GroupOOFConfig, build_group_keys

DATASET = ROOT / "data/processed/clean_dataset_v6_trusted.csv"
SPLIT_MANIFEST = ROOT / "ml/reports/v6_phase2/run_20261127_03/V6_PHASE2_SPLIT_MANIFEST.json"
SELECTION = ROOT / "ml/reports/v6_phase2/run_20261127_03/V6_PHASE2_MODEL_SELECTION.json"
RESEARCH_ROOT = ROOT / "ml/research/phase4"
SEEDS = (42, 2025, 2026, 7777, 20261126)
INNER_SPLITS = 3
EXPECTED_DATASET_SHA256 = "dab50488d8ecee71278c2bc045b833a7b07e06f8dbb7463bf0dc54b1a9146903"
SEGMENTS = {
    "room": "Phòng trọ",
    "mini_apartment_g1": "Căn hộ mini",
    "apartment": "Căn hộ chung cư",
    "house": "Nhà nguyên căn",
}


def _metrics(actual: np.ndarray, predicted: np.ndarray) -> dict[str, Any]:
    actual = np.asarray(actual, dtype=float)
    predicted = np.asarray(predicted, dtype=float)
    error = predicted - actual
    absolute = np.abs(error)
    relative = absolute / np.where(actual != 0, np.abs(actual), np.nan)
    finite_relative = relative[np.isfinite(relative)]
    return {
        "n": int(len(actual)),
        "mae_vnd": float(np.mean(absolute)),
        "medae_vnd": float(np.median(absolute)),
        "rmse_vnd": float(np.sqrt(np.mean(error**2))),
        "r2": float(1 - np.sum(error**2) / np.sum((actual - actual.mean()) ** 2)) if np.unique(actual).size > 1 else None,
        "mape_pct": float(np.mean(finite_relative) * 100) if finite_relative.size else None,
        "wape_pct": float(absolute.sum() / np.abs(actual).sum() * 100) if np.abs(actual).sum() else None,
        "bias_vnd": float(error.mean()),
        "underpred_pct": float((error < 0).mean() * 100),
        "within_10pct": float((relative <= 0.10).mean() * 100),
        "within_20pct": float((relative <= 0.20).mean() * 100),
        "within_30pct": float((relative <= 0.30).mean() * 100),
        "negative_prediction_count": int((predicted < 0).sum()),
        "zero_prediction_count": int((predicted == 0).sum()),
        "nonfinite_prediction_count": int((~np.isfinite(predicted)).sum()),
    }


def _xgb_preprocessor(categorical: list[str], numerical: list[str]) -> ColumnTransformer:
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
            (
                "numeric",
                SimpleImputer(strategy="median", add_indicator=True),
                numerical,
            ),
        ],
        remainder="drop",
    )


def _prepare(frame: pd.DataFrame, categorical: list[str], numerical: list[str]) -> pd.DataFrame:
    result = frame[categorical + numerical].copy()
    for column in categorical:
        result[column] = result[column].fillna("unknown").astype(str)
    for column in numerical:
        result[column] = pd.to_numeric(result[column], errors="coerce")
    return result


def _load_configurations() -> dict[str, dict[str, Any]]:
    payload = json.loads(SELECTION.read_text(encoding="utf-8"))
    configurations: dict[str, dict[str, Any]] = {}
    for segment in SEGMENTS:
        selection = payload[segment]["development_selection"]["XGBoost"]
        if selection["algorithm"] != "XGBoost":
            raise RuntimeError(f"unexpected algorithm for {segment}")
        config = json.loads(selection["config_json"])
        configurations[segment] = {
            "trial": int(selection["trial"]),
            "config_json": selection["config_json"],
            "params": config,
        }
    return configurations


def _load_development_rows(data: pd.DataFrame, manifest: dict[str, Any], segment: str) -> pd.DataFrame:
    assignments = manifest["segments"][segment]["assignments"]
    development_ids = [item["row_id"] for item in assignments if item["partition"] == "development"]
    final_test_ids = [item["row_id"] for item in assignments if item["partition"] == "final_test"]
    if set(development_ids) & set(final_test_ids):
        raise RuntimeError(f"development/final-test row overlap for {segment}")
    if not development_ids:
        raise RuntimeError(f"empty development partition for {segment}")
    return data.loc[development_ids].copy().reset_index(drop=True)


def _fit_fold(
    train_frame: pd.DataFrame,
    valid_frame: pd.DataFrame,
    train_target: np.ndarray,
    valid_target: np.ndarray,
    train_groups: np.ndarray,
    profile_id: str,
    params: dict[str, Any],
    seed: int,
) -> dict[str, Any]:
    profile = V6_FOUNDATION_CONTRACT.profile(profile_id)
    categorical = list(profile.categorical_features)
    numerical = list(profile.numerical_features) + list(profile.target_derived_features)
    config = GroupOOFConfig(
        group_cols=("property_type", "district"),
        n_splits=5,
        smoothing=8.0,
        seed=seed,
        min_train_groups=5,
    )
    builder = V6FeatureBuilderV31(profile_id=profile_id, oof_config=config)
    train_batch = builder.fit_transform_oof(train_frame, train_target, train_groups)
    valid_batch = builder.transform(valid_frame)
    train_x = _prepare(train_batch.frame, categorical, numerical)
    valid_x = _prepare(valid_batch.frame, categorical, numerical)
    model = Pipeline(
        [
            ("prep", _xgb_preprocessor(categorical, numerical)),
            (
                "model",
                XGBRegressor(
                    **params,
                    objective="reg:squarederror",
                    random_state=seed,
                    n_jobs=-1,
                    tree_method="hist",
                    verbosity=0,
                ),
            ),
        ]
    )
    started = time.perf_counter()
    model.fit(train_x, np.log1p(train_target))
    training_seconds = time.perf_counter() - started
    prediction_started = time.perf_counter()
    predicted = np.expm1(np.asarray(model.predict(valid_x), dtype=float))
    prediction_ms_per_row = (time.perf_counter() - prediction_started) / max(len(valid_x), 1) * 1000
    return {
        "feature_count": len(profile.ordered_features),
        "training_seconds": training_seconds,
        "prediction_ms_per_row": prediction_ms_per_row,
        **_metrics(valid_target, predicted),
    }


def run(output_root: Path = RESEARCH_ROOT) -> dict[str, Any]:
    """Run the Phase 4 benchmark explicitly; never overwrite an existing run."""
    output_root = Path(output_root)
    if output_root.exists() and any(output_root.iterdir()):
        raise FileExistsError(f"refusing to overwrite existing Phase 4 output: {output_root}")
    output_root.mkdir(parents=True, exist_ok=False)
    data = pd.read_csv(DATASET, low_memory=False)
    import hashlib
    if hashlib.sha256(DATASET.read_bytes()).hexdigest() != EXPECTED_DATASET_SHA256:
        raise RuntimeError("trusted dataset SHA256 mismatch")
    if V6_FOUNDATION_CONTRACT.version != "v6_foundation_3":
        raise RuntimeError("unexpected V6 contract version")
    manifest = json.loads(SPLIT_MANIFEST.read_text(encoding="utf-8"))
    if manifest["seed"] != 20261126 or manifest["test_size"] != 0.2:
        raise RuntimeError("unexpected approved split manifest")
    configurations = _load_configurations()
    results: list[dict[str, Any]] = []
    for segment, label in SEGMENTS.items():
        development = _load_development_rows(data, manifest, segment)
        target = pd.to_numeric(development["price_vnd"], errors="coerce").to_numpy(dtype=float)
        groups = build_group_keys(development).to_numpy(dtype=object)
        if not np.isfinite(target).all() or (target < 0).any():
            raise RuntimeError(f"invalid development target for {segment}")
        for seed in SEEDS:
            for fold, (train_idx, valid_idx) in enumerate(
                GroupKFold(n_splits=INNER_SPLITS).split(development, target, groups)
            ):
                train_groups = set(groups[train_idx].tolist())
                valid_groups = set(groups[valid_idx].tolist())
                if train_groups & valid_groups:
                    raise RuntimeError(f"group overlap in {segment}, seed {seed}, fold {fold}")
                fold_result = _fit_fold(
                    development.iloc[train_idx].copy(),
                    development.iloc[valid_idx].copy(),
                    target[train_idx],
                    target[valid_idx],
                    groups[train_idx],
                    segment,
                    configurations[segment]["params"],
                    seed,
                )
                results.append(
                    {
                        "segment": segment,
                        "label": label,
                        "seed": seed,
                        "fold": fold,
                        "config_trial": configurations[segment]["trial"],
                        "config_json": configurations[segment]["config_json"],
                        "final_holdout_used": False,
                        **fold_result,
                    }
                )
    result = {
        "status": "COMPLETED",
        "dataset": str(DATASET.relative_to(ROOT)).replace("\\", "/"),
        "dataset_sha256": EXPECTED_DATASET_SHA256,
        "contract_version": V6_FOUNDATION_CONTRACT.version,
        "builder_version": "v6_builder_v3_1",
        "split_manifest": str(SPLIT_MANIFEST.relative_to(ROOT)).replace("\\", "/"),
        "selection_source": str(SELECTION.relative_to(ROOT)).replace("\\", "/"),
        "seeds": list(SEEDS),
        "group_kfold_splits": INNER_SPLITS,
        "final_holdout_used": False,
        "results": results,
    }
    (output_root / "fold_results.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    with (output_root / "fold_results.csv").open("w", newline="", encoding="utf-8") as handle:
        fields = list(results[0].keys())
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        writer.writerows(results)
    (output_root / "experiment_metadata.json").write_text(
        json.dumps({k: v for k, v in result.items() if k != "results"}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return {"output_root": str(output_root), "records": len(results), "final_holdout_used": False}


def main() -> None:
    parser = argparse.ArgumentParser(description="Phase 4 XGBoost multi-seed benchmark")
    parser.add_argument("--output-root", type=Path, default=RESEARCH_ROOT)
    args = parser.parse_args()
    print(json.dumps(run(args.output_root), ensure_ascii=False))


if __name__ == "__main__":
    main()
