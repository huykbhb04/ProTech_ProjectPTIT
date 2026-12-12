"""Conservative v6 rental-price candidate; never replaces production models.

Uses only the location-audited subset, treats crawled zero amenities as
missing, and fits the preprocessing only on training data. A separate
calibration split yields an empirical 90% conformal interval.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from catboost import CatBoostRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, median_absolute_error, r2_score
from sklearn.model_selection import GroupShuffleSplit, train_test_split

BASE = Path(__file__).resolve().parents[2]
DATA = BASE / "data" / "processed" / "clean_dataset_v6_trusted.csv"
MODEL = BASE / "models" / "candidates" / "catboost_v6_candidate.pkl"
REPORT = BASE / "data" / "reports" / "v6_candidate_report.json"
CATEGORICAL = ["property_type", "district"]
NUMERICAL = [
    "area_m2", "bedrooms", "bathrooms", "floor", "total_floors",
    "has_ac", "has_water_heater", "has_parking", "has_wifi",
    "has_elevator", "has_balcony", "has_private_bathroom",
    "has_fingerprint", "has_loft", "free_hours", "has_washing_machine", "has_fridge",
]
FEATURES = CATEGORICAL + NUMERICAL
SEED = 42


def prepare_features(df):
    features = df.reindex(columns=FEATURES).copy()
    for col in CATEGORICAL:
        features[col] = features[col].fillna("unknown").astype(str)
    for col in NUMERICAL:
        features[col] = pd.to_numeric(features[col], errors="coerce").astype(float)
    return features


def metrics(y, pred):
    y = np.asarray(y, dtype=float)
    pred = np.asarray(pred, dtype=float)
    abs_error = np.abs(y - pred)
    return {
        "n": len(y),
        "mae_vnd": round(float(mean_absolute_error(y, pred))),
        "medae_vnd": round(float(median_absolute_error(y, pred))),
        "rmse_vnd": round(float(np.sqrt(mean_squared_error(y, pred)))),
        "wape_pct": round(float(abs_error.sum() / y.sum() * 100), 2),
        "mape_pct": round(float(np.mean(abs_error / y) * 100), 2),
        "r2": round(float(r2_score(y, pred)), 4) if len(y) > 1 else None,
        "within_20pct": round(float(np.mean(abs_error / y <= 0.2) * 100), 2),
    }


def predict(model, features):
    return np.maximum(np.expm1(model.predict(features)), 0)


def conformal_quantile(scores, alpha=0.1):
    scores = np.asarray(scores, dtype=float)
    if not len(scores):
        raise ValueError("Calibration set must not be empty")
    rank = min(len(scores), int(np.ceil((len(scores) + 1) * (1 - alpha))))
    return float(np.partition(scores, rank - 1)[rank - 1])


def split_groups(df):
    # Group by a listing identity where available, otherwise source URL. Exact
    # duplicate keys cannot land on both sides of the evaluation split.
    ids = df.get("listing_id", pd.Series("", index=df.index)).fillna("").astype(str)
    urls = df.get("source_url", pd.Series("", index=df.index)).fillna("").astype(str)
    keys = [i if i and i.lower() != "nan" else (u if u and u.lower() != "nan" else f"row-{idx}")
            for idx, (i, u) in enumerate(zip(ids, urls))]
    train, test = next(GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=SEED).split(df, groups=keys))
    return train, test, {"groups": len(set(keys)), "duplicate_groups": len(keys) - len(set(keys))}


def train_candidate(df, train_idx, test_idx, label, calibrate=True):
    train_df = df.iloc[train_idx]
    test_df = df.iloc[test_idx]
    if calibrate:
        fit_df, cal_df = train_test_split(train_df, test_size=0.2, random_state=SEED,
                                          stratify=train_df["property_type"])
    else:
        fit_df, cal_df = train_df, None
    model = CatBoostRegressor(iterations=450, depth=5, learning_rate=0.04,
                              l2_leaf_reg=6, loss_function="RMSE", random_seed=SEED,
                              cat_features=CATEGORICAL, thread_count=4, verbose=False,
                              allow_writing_files=False)
    model.fit(prepare_features(fit_df), np.log1p(fit_df["price_vnd"].astype(float)))
    y_test = test_df["price_vnd"].astype(float).to_numpy()
    pred = predict(model, prepare_features(test_df))
    result = {"split": label, "train_n": len(fit_df), "calibration_n": len(cal_df) if calibrate else 0,
              "test_n": len(test_df), "overall": metrics(y_test, pred), "by_type": {}}
    for kind, group in test_df.groupby("property_type"):
        positions = test_df.index.isin(group.index)
        result["by_type"][kind] = metrics(y_test[positions], pred[positions])
    if calibrate:
        cal_y = cal_df["price_vnd"].astype(float).to_numpy()
        cal_pred = predict(model, prepare_features(cal_df))
        # A single global calibration set, distinct from the held-out test.
        # Coverage is empirical and conditional coverage is not guaranteed.
        q = conformal_quantile(np.abs(np.log1p(cal_y) - np.log1p(cal_pred)))
        lower = np.maximum(np.expm1(np.log1p(pred) - q), 0)
        upper = np.expm1(np.log1p(pred) + q)
        result["interval_90"] = {
            "method": "split_conformal_absolute_log_residual",
            "q_log": q,
            "test_coverage": round(float(np.mean((y_test >= lower) & (y_test <= upper))), 4),
            "median_width_vnd": round(float(np.median(upper - lower))),
            "by_type_coverage": {
                kind: round(float(np.mean((y_test[test_df.index.isin(group.index)] >= lower[test_df.index.isin(group.index)]) &
                                            (y_test[test_df.index.isin(group.index)] <= upper[test_df.index.isin(group.index)]))), 4)
                for kind, group in test_df.groupby("property_type")
            },
        }
    return model, result


def run(data_path=DATA, model_path=MODEL, report_path=REPORT):
    raw = data_path.read_bytes()
    df = pd.read_csv(data_path).reset_index(drop=True)
    df["price_vnd"] = pd.to_numeric(df["price_vnd"], errors="coerce")
    df["area_m2"] = pd.to_numeric(df["area_m2"], errors="coerce")
    df = df.dropna(subset=["price_vnd", "area_m2", "district", "property_type"])
    df = df[(df["price_vnd"] > 0) & (df["area_m2"] > 0)].reset_index(drop=True)
    if df.empty or ("quality_status" in df and not df["quality_status"].eq("trusted").all()):
        raise ValueError("Input must be a nonempty trusted v6 dataset")

    tr, te, group_meta = split_groups(df)
    model, primary = train_candidate(df, tr, te, "grouped_listing", calibrate=True)
    date = pd.to_datetime(df.get("crawled_at"), errors="coerce")
    checks = []
    if date.notna().sum() >= 100 and date.dt.date.nunique() >= 3:
        valid_dates = date.dropna().sort_values()
        cutoff = valid_dates.iloc[int(len(valid_dates) * 0.8)]
        older = np.flatnonzero(date < cutoff)
        newer = np.flatnonzero(date >= cutoff)
        if len(older) >= 100 and len(newer) >= 50:
            _, temporal = train_candidate(df, older, newer, "temporal", calibrate=False)
            checks.append(temporal)
    else:
        checks.append({"split": "temporal", "skipped": "fewer than 3 distinct crawl dates"})

    random_tr, random_te = train_test_split(np.arange(len(df)), test_size=0.2,
                                            random_state=SEED, stratify=df["property_type"])
    _, random_result = train_candidate(df, random_tr, random_te, "random_comparison", calibrate=False)
    checks.append(random_result)

    district_counts = df["district"].value_counts()
    if len(district_counts) > 1 and district_counts.iloc[0] >= 50:
        unseen_district = district_counts.index[0]
        geo_te = np.flatnonzero(df["district"].eq(unseen_district))
        geo_tr = np.flatnonzero(~df["district"].eq(unseen_district))
        _, geo_result = train_candidate(df, geo_tr, geo_te,
                                        f"geo_unseen_district:{unseen_district}", calibrate=False)
        checks.append(geo_result)

    dataset_hash = hashlib.sha256(raw).hexdigest()
    bundle = {
        "model": model, "model_type": "catboost_v6_candidate", "schema_version": "v6.0",
        "features": FEATURES, "categorical": CATEGORICAL,
        "dataset_sha256": dataset_hash, "amenity_zero_policy": "unverified_is_missing",
        "conformal_q_log_90": primary["interval_90"]["q_log"],
        "status": "candidate_not_promoted",
    }
    report = {
        "dataset": str(data_path), "dataset_sha256": dataset_hash,
        "model_path": str(model_path), "status": "candidate_not_promoted",
        "primary": primary, "group_info": group_meta, "comparison_checks": checks,
        "limitations": ["Ward-to-district not independently verified",
                        "Crawled amenity zero is unverified, not a confirmed negative",
                        "A single held-out calibration split gives marginal, not conditional, coverage",
                        "Candidate has not been integrated with the production API"],
    }
    if model_path.exists() or report_path.exists():
        raise FileExistsError("Candidate artifact/report already exists; choose new output paths")
    joblib.dump(bundle, model_path)
    report_path.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", type=Path, default=DATA)
    parser.add_argument("--model", type=Path, default=MODEL)
    parser.add_argument("--report", type=Path, default=REPORT)
    args = parser.parse_args()
    run(args.data, args.model, args.report)
