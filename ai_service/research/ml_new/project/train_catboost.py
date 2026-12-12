"""Train and evaluate four independent CatBoost rent models.

Uses only datasets/*.csv produced by build_clean_datasets.py. Test data is
split once and is not used for model selection. Models are not deployed.
"""
from __future__ import annotations

import json
import math
import shutil
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from catboost import CatBoostRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "datasets"
MODEL_DIR = ROOT / "models"
REPORT_DIR = ROOT / "reports"
TARGET = "monthly_total_rent_vnd"
SEED = 20261212
TEST_SIZE = 0.15
VALID_SIZE_OF_REMAINDER = 0.17647058823529413  # gives 70/15/15 overall

SEGMENTS = ("room", "mini_apartment", "house", "apartment")
CATEGORICAL = {
    "district_observed", "ward_observed", "unit_layout_type_research",
}
IDENTITY = {
    "record_hash", "listing_id_observed", "source_url_observed",
    "research_source_file", "research_row_number",
}

# A small, auditable search rather than an unconstrained hyperparameter sweep.
CANDIDATES = (
    {"name": "baseline_raw", "log_target": False, "depth": 6, "learning_rate": 0.05, "iterations": 1200, "l2_leaf_reg": 5, "random_strength": 1.0, "bagging_temperature": 1.0},
    {"name": "regularized_raw", "log_target": False, "depth": 5, "learning_rate": 0.04, "iterations": 1600, "l2_leaf_reg": 10, "random_strength": 1.0, "bagging_temperature": 1.0},
    {"name": "deep_raw", "log_target": False, "depth": 7, "learning_rate": 0.035, "iterations": 1600, "l2_leaf_reg": 8, "random_strength": 0.5, "bagging_temperature": 0.5},
    {"name": "baseline_log", "log_target": True, "depth": 6, "learning_rate": 0.05, "iterations": 1200, "l2_leaf_reg": 5, "random_strength": 1.0, "bagging_temperature": 1.0},
    {"name": "regularized_log", "log_target": True, "depth": 5, "learning_rate": 0.04, "iterations": 1600, "l2_leaf_reg": 10, "random_strength": 1.0, "bagging_temperature": 1.0},
)


@dataclass
class SplitInfo:
    train_rows: int
    validation_rows: int
    test_rows: int
    seed: int


def feature_columns(frame: pd.DataFrame) -> list[str]:
    return [column for column in frame.columns if column not in IDENTITY | {TARGET, "price_target_method"}]


def prepare_features(frame: pd.DataFrame, columns: list[str]) -> tuple[pd.DataFrame, list[str]]:
    x = frame[columns].copy()
    cat_cols: list[str] = []
    for column in columns:
        if column in CATEGORICAL:
            cat_cols.append(column)
            x[column] = x[column].fillna("__MISSING__").astype(str)
        else:
            x[column] = pd.to_numeric(x[column], errors="coerce")
    return x, cat_cols


def target_strata(y: pd.Series) -> pd.Series | None:
    # Quantile bins preserve the target spread where every bin has enough rows.
    try:
        bins = pd.qcut(y.rank(method="first"), q=min(5, len(y)), labels=False, duplicates="drop")
        counts = bins.value_counts()
        if len(counts) >= 2 and counts.min() >= 2:
            return bins
    except (ValueError, TypeError):
        pass
    return None


def split_data(frame: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame, SplitInfo]:
    strata = target_strata(frame[TARGET])
    train_val, test = train_test_split(
        frame, test_size=TEST_SIZE, random_state=SEED,
        stratify=strata if strata is not None else None,
    )
    train_strata = target_strata(train_val[TARGET])
    train, validation = train_test_split(
        train_val,
        test_size=VALID_SIZE_OF_REMAINDER,
        random_state=SEED,
        stratify=train_strata if train_strata is not None else None,
    )
    return train, validation, test, SplitInfo(len(train), len(validation), len(test), SEED)


def metrics(y_true: np.ndarray, prediction: np.ndarray) -> dict[str, float]:
    error = y_true - prediction
    denominator = float(np.abs(y_true).sum())
    return {
        "mae_vnd": float(mean_absolute_error(y_true, prediction)),
        "rmse_vnd": float(math.sqrt(mean_squared_error(y_true, prediction))),
        "wape_pct": float(100 * np.abs(error).sum() / denominator) if denominator else float("nan"),
        "r2": float(r2_score(y_true, prediction)) if len(y_true) > 1 else float("nan"),
    }


def error_by_target_band(y_true: np.ndarray, prediction: np.ndarray) -> list[dict[str, Any]]:
    edges = [0, 3_000_000, 5_000_000, 10_000_000, float("inf")]
    labels = ["<3m", "3m-5m", "5m-10m", ">=10m"]
    bands = pd.cut(y_true, bins=edges, labels=labels, right=False)
    result = []
    for label in labels:
        mask = np.asarray(bands == label)
        if mask.any():
            values = metrics(y_true[mask], prediction[mask])
            values.update({"band": label, "rows": int(mask.sum())})
            result.append(values)
    return result


def fit_candidate(config: dict[str, Any], train: pd.DataFrame, validation: pd.DataFrame, columns: list[str], segment_dir: Path) -> tuple[CatBoostRegressor, dict[str, Any]]:
    x_train, cat_cols = prepare_features(train, columns)
    x_val, _ = prepare_features(validation, columns)
    y_train = train[TARGET].to_numpy(dtype=float)
    y_val = validation[TARGET].to_numpy(dtype=float)
    fit_y_train = np.log1p(y_train) if config["log_target"] else y_train
    fit_y_val = np.log1p(y_val) if config["log_target"] else y_val
    model = CatBoostRegressor(
        loss_function="RMSE",
        eval_metric="RMSE",
        depth=config["depth"],
        learning_rate=config["learning_rate"],
        iterations=config["iterations"],
        l2_leaf_reg=config["l2_leaf_reg"],
        random_strength=config["random_strength"],
        bagging_temperature=config["bagging_temperature"],
        random_seed=SEED,
        thread_count=4,
        allow_writing_files=False,
        verbose=False,
    )
    model.fit(
        x_train, fit_y_train,
        cat_features=cat_cols,
        eval_set=(x_val, fit_y_val),
        use_best_model=True,
        early_stopping_rounds=100,
        verbose=False,
    )
    raw_pred = model.predict(x_val)
    pred = np.expm1(raw_pred) if config["log_target"] else raw_pred
    pred = np.maximum(pred, 0)
    result = {
        "config": config,
        "validation": metrics(y_val, pred),
        "validation_by_target_band": error_by_target_band(y_val, pred),
        "best_iteration": int(model.get_best_iteration()),
        "feature_columns": columns,
        "categorical_features": cat_cols,
    }
    return model, result


def choose_candidate(results: list[dict[str, Any]]) -> dict[str, Any]:
    # MAE is the primary business metric; WAPE breaks ties.
    return min(results, key=lambda item: (item["validation"]["mae_vnd"], item["validation"]["wape_pct"]))


def train_segment(segment: str) -> dict[str, Any]:
    path = DATA_DIR / f"{segment}_dataset.csv"
    frame = pd.read_csv(path, encoding="utf-8-sig", low_memory=False)
    columns = feature_columns(frame)
    train, validation, test, split_info = split_data(frame)
    segment_dir = MODEL_DIR / segment
    segment_dir.mkdir(parents=True, exist_ok=True)

    candidate_results: list[dict[str, Any]] = []
    candidate_models: dict[str, CatBoostRegressor] = {}
    for config in CANDIDATES:
        model, result = fit_candidate(config, train, validation, columns, segment_dir)
        candidate_results.append(result)
        candidate_models[config["name"]] = model

    selected = choose_candidate(candidate_results)
    selected_name = selected["config"]["name"]
    selected_config = selected["config"]

    # Refit the selected configuration on train+validation only. Test remains untouched.
    development = pd.concat([train, validation], ignore_index=True)
    x_dev, cat_cols = prepare_features(development, columns)
    y_dev = development[TARGET].to_numpy(dtype=float)
    fit_y_dev = np.log1p(y_dev) if selected_config["log_target"] else y_dev
    final_model = CatBoostRegressor(
        loss_function="RMSE", eval_metric="RMSE",
        depth=selected_config["depth"], learning_rate=selected_config["learning_rate"],
        iterations=max(1, selected["best_iteration"] + 1),
        l2_leaf_reg=selected_config["l2_leaf_reg"],
        random_strength=selected_config["random_strength"],
        bagging_temperature=selected_config["bagging_temperature"],
        random_seed=SEED, thread_count=4, allow_writing_files=False, verbose=False,
    )
    final_model.fit(x_dev, fit_y_dev, cat_features=cat_cols, verbose=False)
    model_path = segment_dir / "model.cbm"
    final_model.save_model(model_path)

    x_test, _ = prepare_features(test, columns)
    y_test = test[TARGET].to_numpy(dtype=float)
    test_raw = final_model.predict(x_test)
    test_pred = np.expm1(test_raw) if selected_config["log_target"] else test_raw
    test_pred = np.maximum(test_pred, 0)
    test_metrics = metrics(y_test, test_pred)
    test_bands = error_by_target_band(y_test, test_pred)

    metadata = {
        "segment": segment,
        "dataset": str(path),
        "rows": int(len(frame)),
        "split": asdict(split_info),
        "feature_columns": columns,
        "categorical_features": cat_cols,
        "target": TARGET,
        "selected_candidate": selected_name,
        "selected_config": selected_config,
        "validation_candidates": candidate_results,
        "test_metrics": test_metrics,
        "test_by_target_band": test_bands,
        "test_rows": int(len(test)),
        "seed": SEED,
        "selection_rule": "lowest validation MAE, WAPE tie-break; test held out until final evaluation",
    }
    (segment_dir / "metadata.json").write_text(json.dumps(metadata, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    return metadata


def main() -> None:
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    results = {segment: train_segment(segment) for segment in SEGMENTS}
    report = {
        "project": "smart_proptech_ml_new",
        "algorithm": "CatBoostRegressor",
        "target": TARGET,
        "seed": SEED,
        "test_used_for_selection": False,
        "segments": results,
    }
    (REPORT_DIR / "catboost_results.json").write_text(json.dumps(report, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2, default=str))


if __name__ == "__main__":
    main()
