"""Check CatBoost validation stability on repeated development splits.

The original held-out test set is never read by this script. It retrains the
selected configuration on alternate train/validation splits and reports the
spread of validation metrics.
"""
from __future__ import annotations

import json
import math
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
SEEDS = (20261212, 20261213, 20261214)
TEST_SIZE = 0.15
VALID_SIZE_OF_REMAINDER = 0.17647058823529413
CATEGORICAL = {"district_observed", "ward_observed", "unit_layout_type_research"}
IDENTITY = {"record_hash", "listing_id_observed", "source_url_observed", "research_source_file", "research_row_number"}


def strata(y: pd.Series) -> pd.Series | None:
    try:
        bins = pd.qcut(y.rank(method="first"), q=min(5, len(y)), labels=False, duplicates="drop")
        if len(bins.value_counts()) >= 2 and bins.value_counts().min() >= 2:
            return bins
    except (ValueError, TypeError):
        pass
    return None


def split(frame: pd.DataFrame, seed: int) -> tuple[pd.DataFrame, pd.DataFrame]:
    train_val, _held_out = train_test_split(
        frame, test_size=TEST_SIZE, random_state=seed,
        stratify=strata(frame[TARGET]),
    )
    train, validation = train_test_split(
        train_val, test_size=VALID_SIZE_OF_REMAINDER, random_state=seed,
        stratify=strata(train_val[TARGET]),
    )
    return train, validation


def prepare(frame: pd.DataFrame, columns: list[str]) -> tuple[pd.DataFrame, list[str]]:
    x = frame[columns].copy()
    categorical = []
    for column in columns:
        if column in CATEGORICAL:
            categorical.append(column)
            x[column] = x[column].fillna("__MISSING__").astype(str)
        else:
            x[column] = pd.to_numeric(x[column], errors="coerce")
    return x, categorical


def score(y_true: np.ndarray, pred: np.ndarray) -> dict[str, float]:
    error = y_true - pred
    return {
        "mae_vnd": float(mean_absolute_error(y_true, pred)),
        "rmse_vnd": float(math.sqrt(mean_squared_error(y_true, pred))),
        "wape_pct": float(100 * np.abs(error).sum() / np.abs(y_true).sum()),
        "r2": float(r2_score(y_true, pred)),
    }


def main() -> None:
    results: dict[str, Any] = {}
    for segment in ("room", "mini_apartment", "house", "apartment"):
        metadata = json.loads((MODEL_DIR / segment / "metadata.json").read_text(encoding="utf-8"))
        config = metadata["selected_config"]
        selected_candidate = next(
            item
            for item in metadata["validation_candidates"]
            if item["config"]["name"] == metadata["selected_candidate"]
        )
        best_iteration = max(1, int(selected_candidate["best_iteration"] + 1))
        frame = pd.read_csv(DATA_DIR / f"{segment}_dataset.csv", low_memory=False)
        columns = metadata["feature_columns"]
        rows = []
        for seed in SEEDS:
            train, validation = split(frame, seed)
            x_train, cat_features = prepare(train, columns)
            x_validation, _ = prepare(validation, columns)
            y_train = train[TARGET].to_numpy(dtype=float)
            y_validation = validation[TARGET].to_numpy(dtype=float)
            fit_target = np.log1p(y_train) if config["log_target"] else y_train
            model = CatBoostRegressor(
                loss_function="RMSE", eval_metric="RMSE", depth=config["depth"],
                learning_rate=config["learning_rate"], iterations=best_iteration,
                l2_leaf_reg=config["l2_leaf_reg"], random_strength=config["random_strength"],
                bagging_temperature=config["bagging_temperature"], random_seed=seed,
                thread_count=4, allow_writing_files=False, verbose=False,
            )
            model.fit(x_train, fit_target, cat_features=cat_features, verbose=False)
            prediction = model.predict(x_validation)
            if config["log_target"]:
                prediction = np.expm1(prediction)
            rows.append({"seed": seed, "train_rows": len(train), "validation_rows": len(validation), **score(y_validation, np.maximum(prediction, 0))})
        metric_names = ("mae_vnd", "rmse_vnd", "wape_pct", "r2")
        summary = {}
        for metric in metric_names:
            values = np.array([row[metric] for row in rows], dtype=float)
            summary[metric] = {"mean": float(values.mean()), "std": float(values.std(ddof=0)), "min": float(values.min()), "max": float(values.max())}
        results[segment] = {"selected_candidate": metadata["selected_candidate"], "runs": rows, "summary": summary}
    report = {"seeds": list(SEEDS), "test_used": False, "segments": results}
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    (REPORT_DIR / "catboost_stability.json").write_text(json.dumps(report, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2, default=str))


if __name__ == "__main__":
    main()
