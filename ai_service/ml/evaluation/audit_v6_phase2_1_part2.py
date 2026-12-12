"""V6 Phase 2.1 Reliability & Generalization Audit (Part 2: Multi-seed, Baselines, Residuals, Protection)."""
from __future__ import annotations

import csv
import json
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from catboost import CatBoostRegressor
from lightgbm import LGBMRegressor
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, median_absolute_error, r2_score
from sklearn.model_selection import GroupKFold, GroupShuffleSplit
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

SCRIPT_ROOT = Path(__file__).resolve().parents[2]
if str(SCRIPT_ROOT) not in sys.path:
    sys.path.insert(0, str(SCRIPT_ROOT))

from ml.features.v6_builder import V6FeatureBuilder
from ml.features.v6_contract import V6_FOUNDATION_CONTRACT
from ml.features.v6_group_oof import GroupOOFConfig, build_group_keys
from ml.evaluation.audit_v6_phase2_1_part1 import take_protection_snapshot

RUN_ID = "run_20261127_04"
OUT_DIR = SCRIPT_ROOT / "ml" / "reports" / "v6_phase2_1" / RUN_ID
DATASET_PATH = SCRIPT_ROOT / "data" / "processed" / "clean_dataset_v6_trusted.csv"
PHASE2_SEL_PATH = SCRIPT_ROOT / "ml" / "reports" / "v6_phase2" / "run_20261127_03" / "V6_PHASE2_MODEL_SELECTION.json"

SEEDS = [42, 2025, 2026, 7777, 20261126]
INNER_SPLITS = 3
OUTER_TEST_SIZE = 0.20

SEGMENTS = {
    "room": "Phòng trọ",
    "mini_apartment_g1": "Căn hộ mini",
    "apartment": "Căn hộ chung cư",
    "house": "Nhà nguyên căn",
}
ALGORITHMS = ["CatBoost", "LightGBM", "RandomForest", "Ridge"]


def compute_metrics(y: np.ndarray, pred: np.ndarray) -> dict[str, Any]:
    y = np.asarray(y, dtype=float)
    pred = np.asarray(pred, dtype=float)
    err = pred - y
    abs_err = np.abs(err)
    rel = abs_err / np.where(y != 0, np.abs(y), np.nan)
    return {
        "n": int(len(y)),
        "mae_vnd": float(mean_absolute_error(y, pred)),
        "medae_vnd": float(median_absolute_error(y, pred)),
        "rmse_vnd": float(np.sqrt(mean_squared_error(y, pred))),
        "r2": float(r2_score(y, pred)) if len(y) > 1 and np.unique(y).size > 1 else None,
        "wape_pct": float(abs_err.sum() / np.abs(y).sum() * 100) if np.abs(y).sum() else None,
        "bias_vnd": float(np.mean(err)),
        "within_10pct": float(np.mean(rel <= 0.10) * 100),
        "within_20pct": float(np.mean(rel <= 0.20) * 100),
        "within_30pct": float(np.mean(rel <= 0.30) * 100),
    }


def sklearn_preprocessor(categorical: list[str], numerical: list[str], scale: bool) -> ColumnTransformer:
    num_steps: list[tuple[str, Any]] = [("imputer", SimpleImputer(strategy="median", add_indicator=True))]
    if scale:
        num_steps.append(("scaler", StandardScaler()))
    return ColumnTransformer(
        [
            (
                "categorical",
                Pipeline([
                    ("imputer", SimpleImputer(strategy="constant", fill_value="unknown")),
                    ("onehot", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
                ]),
                categorical,
            ),
            ("numeric", Pipeline(num_steps), numerical),
        ],
        remainder="drop",
    )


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
    if name == "LightGBM":
        return Pipeline([
            ("prep", sklearn_preprocessor(categorical, numerical, scale=False)),
            ("model", LGBMRegressor(**config, objective="regression", random_state=seed, n_jobs=-1, verbosity=-1)),
        ])
    if name == "RandomForest":
        return Pipeline([
            ("prep", sklearn_preprocessor(categorical, numerical, scale=False)),
            ("model", RandomForestRegressor(**config, random_state=seed, n_jobs=-1)),
        ])
    if name == "Ridge":
        return Pipeline([
            ("prep", sklearn_preprocessor(categorical, numerical, scale=True)),
            ("model", Ridge(**config)),
        ])
    raise ValueError(name)


def prepare_frame(frame: pd.DataFrame, categorical: list[str], numerical: list[str]) -> pd.DataFrame:
    out = frame[categorical + numerical].copy()
    for col in categorical:
        out[col] = out[col].fillna("unknown").astype(str)
    for col in numerical:
        out[col] = pd.to_numeric(out[col], errors="coerce")
    return out


def compute_baselines(train_raw: pd.DataFrame, train_y: np.ndarray, valid_raw: pd.DataFrame) -> dict[str, np.ndarray]:
    tr = train_raw.reset_index(drop=True).copy()
    tr["__y"] = train_y
    va = valid_raw.reset_index(drop=True).copy()

    global_med = float(np.median(train_y))

    # District median
    dist_med = tr.groupby("district")["__y"].median().to_dict()
    pred_dist = va["district"].map(dist_med).fillna(global_med).to_numpy(dtype=float)

    # Property type + district median
    pt_dist_med = tr.groupby(["property_type", "district"])["__y"].median().to_dict()
    pred_pt_dist = np.array([
        pt_dist_med.get((pt, d), dist_med.get(d, global_med))
        for pt, d in zip(va["property_type"], va["district"])
    ], dtype=float)

    # Property type + district + area bucket median (fallback to pt_dist if bucket < 5)
    area_tr = pd.to_numeric(tr["area_m2"], errors="coerce")
    area_va = pd.to_numeric(va["area_m2"], errors="coerce")
    bins = [-np.inf, 20, 35, 60, 100, np.inf]
    labels = ["<=20", "20-35", "35-60", "60-100", ">100"]
    tr["__ab"] = pd.cut(area_tr, bins=bins, labels=labels).astype(str)
    va["__ab"] = pd.cut(area_va, bins=bins, labels=labels).astype(str)
    grp_stats = tr.groupby(["property_type", "district", "__ab"])["__y"].agg(["median", "count"])
    bucket_med = {
        k: float(row["median"])
        for k, row in grp_stats.iterrows()
        if row["count"] >= 5
    }
    pred_bucket = np.array([
        bucket_med.get((pt, d, ab), pt_dist_med.get((pt, d), dist_med.get(d, global_med)))
        for pt, d, ab in zip(va["property_type"], va["district"], va["__ab"])
    ], dtype=float)

    return {
        "GlobalSegmentMedian": np.full(len(va), global_med, dtype=float),
        "DistrictMedian": pred_dist,
        "PropertyTypeDistrictMedian": pred_pt_dist,
        "PropertyTypeDistrictAreaBucketMedian": pred_bucket,
    }


def summarize_rows(rows: list[dict[str, Any]], group_keys: list[str], metric_cols: list[str]) -> list[dict[str, Any]]:
    df = pd.DataFrame(rows)
    out = []
    for keys, sub in df.groupby(group_keys, sort=False):
        if not isinstance(keys, tuple):
            keys = (keys,)
        rec: dict[str, Any] = dict(zip(group_keys, keys))
        rec["n_evals"] = int(len(sub))
        for col in metric_cols:
            vals = pd.to_numeric(sub[col], errors="coerce").dropna().to_numpy(dtype=float)
            if len(vals) == 0:
                continue
            mean_v = float(np.mean(vals))
            std_v = float(np.std(vals, ddof=1)) if len(vals) > 1 else 0.0
            rec[f"{col}_mean"] = round(mean_v, 4)
            rec[f"{col}_std"] = round(std_v, 4)
            rec[f"{col}_min"] = round(float(np.min(vals)), 4)
            rec[f"{col}_max"] = round(float(np.max(vals)), 4)
            rec[f"{col}_cv_pct"] = round(abs(std_v / mean_v) * 100, 2) if abs(mean_v) > 1e-9 else None
        out.append(rec)
    return out


def analyze_residuals(oof_df: pd.DataFrame) -> dict[str, Any]:
    res = {}
    for seg, sub in oof_df.groupby("segment"):
        seg_out: dict[str, Any] = {}
        for algo, a_sub in sub.groupby("algorithm"):
            y = a_sub["actual_vnd"].to_numpy(dtype=float)
            p = a_sub["predicted_vnd"].to_numpy(dtype=float)
            resid = p - y
            log_resid = np.log1p(y) - np.log1p(np.maximum(p, 0.0))
            smearing = float(np.mean(np.exp(log_resid)))

            def group_stats(col: str, min_n: int = 10) -> list[dict[str, Any]]:
                items = []
                for k, g in a_sub.groupby(col, dropna=False, observed=False):
                    if len(g) < min_n:
                        continue
                    gy = g["actual_vnd"].to_numpy(dtype=float)
                    gp = g["predicted_vnd"].to_numpy(dtype=float)
                    gr = gp - gy
                    items.append({
                        "group": str(k),
                        "n": int(len(g)),
                        "actual_median_vnd": round(float(np.median(gy))),
                        "pred_median_vnd": round(float(np.median(gp))),
                        "mae_vnd": round(float(np.mean(np.abs(gr)))),
                        "mean_bias_vnd": round(float(np.mean(gr))),
                        "median_residual_vnd": round(float(np.median(gr))),
                        "underpred_pct": round(float(np.mean(gr < 0) * 100), 1),
                    })
                return items

            p90_thresh = float(np.percentile(y, 90))
            tail = a_sub[a_sub["actual_vnd"] >= p90_thresh]
            tail_r = (tail["predicted_vnd"] - tail["actual_vnd"]).to_numpy(dtype=float)

            seg_out[algo] = {
                "n": int(len(a_sub)),
                "mean_bias_vnd": round(float(np.mean(resid))),
                "median_residual_vnd": round(float(np.median(resid))),
                "underprediction_rate_pct": round(float(np.mean(resid < 0) * 100), 2),
                "overprediction_rate_pct": round(float(np.mean(resid > 0) * 100), 2),
                "residual_percentiles_vnd": {
                    f"p{q}": round(float(np.percentile(resid, q)))
                    for q in (5, 10, 25, 50, 75, 90, 95)
                },
                "log_retransformation_diagnostic": {
                    "mean_log1p_actual": round(float(np.mean(np.log1p(y))), 4),
                    "mean_log1p_pred": round(float(np.mean(np.log1p(np.maximum(p, 0.0)))), 4),
                    "duan_smearing_factor_exp_log_resid": round(smearing, 4),
                    "implied_jensen_underprediction_pct": round((1.0 - 1.0 / smearing) * 100, 2) if smearing > 0 else None,
                },
                "high_price_tail_top10pct": {
                    "threshold_vnd": round(p90_thresh),
                    "n": int(len(tail)),
                    "mean_bias_vnd": round(float(np.mean(tail_r))),
                    "median_residual_vnd": round(float(np.median(tail_r))),
                    "mae_vnd": round(float(np.mean(np.abs(tail_r)))),
                    "underpred_pct": round(float(np.mean(tail_r < 0) * 100), 1),
                },
                "by_price_range": group_stats("price_range", min_n=10),
                "by_area_range": group_stats("area_range", min_n=10),
                "by_district": group_stats("district", min_n=15),
                "by_furniture": group_stats("furniture_level", min_n=10),
                "by_missingness_band": group_stats("missing_band", min_n=10),
            }
        res[seg] = seg_out
    return res


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    df = pd.read_csv(DATASET_PATH)
    phase2_sel = json.loads(PHASE2_SEL_PATH.read_text(encoding="utf-8"))

    fold_rows: list[dict[str, Any]] = []
    baseline_rows: list[dict[str, Any]] = []
    oof_records: list[pd.DataFrame] = []

    for profile_id, label in SEGMENTS.items():
        seg_df = df.loc[df["property_type"].astype(str).eq(label)].copy().reset_index(drop=True)
        y_all = pd.to_numeric(seg_df["price_vnd"], errors="coerce").to_numpy(dtype=float)
        seg_groups = build_group_keys(seg_df).to_numpy(dtype=object)
        profile = V6_FOUNDATION_CONTRACT.profile(profile_id)
        cat_cols = list(profile.categorical_features)
        num_cols = list(profile.numerical_features) + list(profile.target_derived_features)

        dev_sel = phase2_sel[profile_id]["development_selection"]

        for seed in SEEDS:
            outer_splitter = GroupShuffleSplit(n_splits=1, test_size=OUTER_TEST_SIZE, random_state=seed)
            dev_idx, _ = next(outer_splitter.split(seg_df, groups=seg_groups))
            dev_raw = seg_df.iloc[dev_idx].copy().reset_index(drop=True)
            y_dev = y_all[dev_idx]
            dev_groups = build_group_keys(dev_raw).to_numpy(dtype=object)

            inner_splitter = GroupKFold(n_splits=INNER_SPLITS)
            oof_cfg = GroupOOFConfig(group_cols=("property_type", "district"), n_splits=5, smoothing=8.0, seed=seed, min_train_groups=5)

            for fold, (tr_idx, va_idx) in enumerate(inner_splitter.split(dev_raw, y_dev, dev_groups)):
                train_raw = dev_raw.iloc[tr_idx].copy()
                valid_raw = dev_raw.iloc[va_idx].copy()
                y_tr = y_dev[tr_idx]
                y_va = y_dev[va_idx]
                g_tr = dev_groups[tr_idx]

                builder = V6FeatureBuilder(profile_id=profile_id, oof_config=oof_cfg)
                tr_batch = builder.fit_transform_oof(train_raw, y_tr, g_tr)
                va_batch = builder.transform(valid_raw)

                # Baselines on exact same fold
                b_preds = compute_baselines(train_raw, y_tr, valid_raw)
                for b_name, b_pred in b_preds.items():
                    bm = compute_metrics(y_va, b_pred)
                    baseline_rows.append({
                        "segment": profile_id,
                        "baseline": b_name,
                        "seed": seed,
                        "fold": fold,
                        **bm,
                    })

                # Algorithms on exact same fold & features
                for algo in ALGORITHMS:
                    cfg = json.loads(dev_sel[algo]["config_json"])
                    model = make_model(algo, cfg, cat_cols, num_cols, seed)
                    tr_x = prepare_frame(tr_batch.frame, cat_cols, num_cols)
                    va_x = prepare_frame(va_batch.frame, cat_cols, num_cols)

                    t0 = time.perf_counter()
                    model.fit(tr_x, np.log1p(y_tr))
                    train_s = time.perf_counter() - t0

                    t1 = time.perf_counter()
                    raw_pred = model.predict(va_x)
                    latency_ms = (time.perf_counter() - t1) / max(len(va_x), 1) * 1000.0
                    pred = np.expm1(np.asarray(raw_pred, dtype=float))

                    m = compute_metrics(y_va, pred)
                    fold_rows.append({
                        "segment": profile_id,
                        "algorithm": algo,
                        "seed": seed,
                        "fold": fold,
                        "train_rows": len(tr_x),
                        "valid_rows": len(va_x),
                        **m,
                        "training_seconds": round(train_s, 4),
                        "latency_ms_per_row": round(latency_ms, 5),
                    })

                    # Store OOF predictions for seed == 20261126 (Phase 2 seed) for residual analysis
                    if seed == 20261126:
                        va_meta = valid_raw[["district", "ward", "furniture_level", "area_m2"]].copy().reset_index(drop=True)
                        miss_frac = va_x.isna().mean(axis=1).to_numpy(dtype=float) + va_x.astype(str).eq("unknown").mean(axis=1).to_numpy(dtype=float)
                        va_meta["missing_band"] = pd.cut(miss_frac, [-0.01, 0.05, 0.20, 0.40, 1.01], labels=["0-5%", "5-20%", "20-40%", ">40%"]).astype(str)
                        va_meta["price_range"] = pd.cut(y_va, [-np.inf, 3_000_000, 5_000_000, 8_000_000, 12_000_000, 20_000_000, np.inf], labels=["<=3m", "3-5m", "5-8m", "8-12m", "12-20m", ">20m"]).astype(str)
                        va_meta["area_range"] = pd.cut(pd.to_numeric(va_meta["area_m2"], errors="coerce"), [-np.inf, 20, 35, 60, 100, np.inf], labels=["<=20", "20-35", "35-60", "60-100", ">100"]).astype(str)
                        va_meta["segment"] = profile_id
                        va_meta["algorithm"] = algo
                        va_meta["actual_vnd"] = y_va
                        va_meta["predicted_vnd"] = pred
                        oof_records.append(va_meta)

        print(f"[Done] segment={profile_id}")

    metric_cols = ["mae_vnd", "medae_vnd", "rmse_vnd", "r2", "wape_pct", "bias_vnd", "within_10pct", "within_20pct", "within_30pct", "training_seconds", "latency_ms_per_row"]
    summary_rows = summarize_rows(fold_rows, ["segment", "algorithm"], metric_cols)
    baseline_summary = summarize_rows(baseline_rows, ["segment", "baseline"], ["mae_vnd", "medae_vnd", "rmse_vnd", "wape_pct", "bias_vnd"])

    # Write CSVs
    pd.DataFrame(fold_rows).to_csv(OUT_DIR / "MULTI_SEED_FOLD_RESULTS.csv", index=False, encoding="utf-8")
    pd.DataFrame(summary_rows).to_csv(OUT_DIR / "MULTI_SEED_SUMMARY.csv", index=False, encoding="utf-8")
    pd.DataFrame(baseline_summary).to_csv(OUT_DIR / "BASELINE_COMPARISON.csv", index=False, encoding="utf-8")

    # Residual analysis
    oof_all = pd.concat(oof_records, ignore_index=True)
    underpred = analyze_residuals(oof_all)
    (OUT_DIR / "UNDERPREDICTION_ANALYSIS.json").write_text(json.dumps(underpred, ensure_ascii=False, indent=2), encoding="utf-8")

    # Model stability JSON
    stability: dict[str, Any] = {
        "seeds": SEEDS,
        "inner_folds": INNER_SPLITS,
        "algorithms_evaluated": ALGORITHMS,
        "algorithms_unavailable": {"XGBoost": "Not installed in Python 3.14.10 environment (skipped, not fabricated)"},
        "segments": {},
    }
    for seg in SEGMENTS:
        seg_sum = [r for r in summary_rows if r["segment"] == seg]
        seg_sum.sort(key=lambda r: r["mae_vnd_mean"])
        top1, top2 = seg_sum[0], seg_sum[1]
        gap_pct = (top2["mae_vnd_mean"] - top1["mae_vnd_mean"]) / top1["mae_vnd_mean"] * 100.0
        # Seed-level win counts
        seg_folds = pd.DataFrame([r for r in fold_rows if r["segment"] == seg])
        seed_means = seg_folds.groupby(["seed", "algorithm"])["mae_vnd"].mean().reset_index()
        seed_winners = {}
        for s, g in seed_means.groupby("seed"):
            w = g.sort_values("mae_vnd").iloc[0]["algorithm"]
            seed_winners[str(int(s))] = w
        stability["segments"][seg] = {
            "ranking_by_15fold_mean_mae": [
                {
                    "algorithm": r["algorithm"],
                    "mae_mean": r["mae_vnd_mean"],
                    "mae_std": r["mae_vnd_std"],
                    "mae_cv_pct": r["mae_vnd_cv_pct"],
                    "r2_mean": r["r2_mean"],
                    "bias_mean": r["bias_vnd_mean"],
                    "wape_mean": r["wape_pct_mean"],
                }
                for r in seg_sum
            ],
            "top1_vs_top2_mae_gap_pct": round(gap_pct, 2),
            "seed_winners": seed_winners,
        }
    (OUT_DIR / "MODEL_STABILITY.json").write_text(json.dumps(stability, ensure_ascii=False, indent=2), encoding="utf-8")

    # Protection audit (Before vs After)
    snap_before = json.loads((OUT_DIR / "_snapshot_before.json").read_text(encoding="utf-8"))
    snap_after = take_protection_snapshot()
    mismatches = [
        {"path": k, "before": snap_before["hashes"].get(k), "after": v}
        for k, v in snap_after["hashes"].items()
        if snap_before["hashes"].get(k) != v
    ]
    prot = {
        "status": "PASS" if len(mismatches) == 0 else "FAIL",
        "protected_files_count": snap_after["count"],
        "mismatches_count": len(mismatches),
        "mismatches": mismatches,
    }
    (OUT_DIR / "PROTECTION_AUDIT.json").write_text(json.dumps(prot, ensure_ascii=False, indent=2), encoding="utf-8")
    print("PROTECTION_AUDIT:", prot["status"], f"({prot['protected_files_count']} files, {prot['mismatches_count']} mismatches)")
    print("STABILITY SUMMARY:")
    for seg, info in stability["segments"].items():
        top = info["ranking_by_15fold_mean_mae"][0]
        print(f"  {seg:18s}: top={top['algorithm']} MAE={top['mae_mean']:,.0f}±{top['mae_std']:,.0f} (CV={top['mae_cv_pct']}%) | gap={info['top1_vs_top2_mae_gap_pct']}% | seed_winners={list(info['seed_winners'].values())}")


if __name__ == "__main__":
    main()
