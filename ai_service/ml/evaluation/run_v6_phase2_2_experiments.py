"""V6 Phase 2.2 Targeted Optimization, Smearing, and High-Price Tail Experiments."""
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
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, median_absolute_error, r2_score
from sklearn.model_selection import GroupKFold, GroupShuffleSplit
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

SCRIPT_ROOT = Path(__file__).resolve().parents[2]
if str(SCRIPT_ROOT) not in sys.path:
    sys.path.insert(0, str(SCRIPT_ROOT))

from ml.features.v6_builder_v3_1 import V6FeatureBuilderV31
from ml.features.v6_contract import V6_FOUNDATION_CONTRACT
from ml.features.v6_group_oof import GroupOOFConfig, build_group_keys

RUN_ID = "run_20261127_05"
OUT_DIR = SCRIPT_ROOT / "ml" / "reports" / "v6_phase2_2" / RUN_ID
DATASET_PATH = SCRIPT_ROOT / "data" / "processed" / "clean_dataset_v6_trusted.csv"

SEEDS = [42, 2025, 2026, 7777, 20261126]
INNER_SPLITS = 3
OUTER_TEST_SIZE = 0.20

SEGMENTS = {
    "room": "Phòng trọ",
    "mini_apartment_g1": "Căn hộ mini",
    "apartment": "Căn hộ chung cư",
    "house": "Nhà nguyên căn",
}

TUNING_GRID: dict[str, list[dict[str, Any]]] = {
    "room": [
        {"config_id": "phase2_cb_baseline", "algorithm": "CatBoost", "early_stop": False, "params": {"depth": 6, "iterations": 220, "l2_leaf_reg": 6, "learning_rate": 0.05}},
        {"config_id": "cb_d5_lr04_i400_l2_6_es", "algorithm": "CatBoost", "early_stop": True, "params": {"depth": 5, "iterations": 400, "l2_leaf_reg": 6, "learning_rate": 0.04}},
        {"config_id": "cb_d6_lr035_i500_l2_8_es", "algorithm": "CatBoost", "early_stop": True, "params": {"depth": 6, "iterations": 500, "l2_leaf_reg": 8, "learning_rate": 0.035}},
        {"config_id": "cb_d7_lr03_i450_l2_10_es", "algorithm": "CatBoost", "early_stop": True, "params": {"depth": 7, "iterations": 450, "l2_leaf_reg": 10, "learning_rate": 0.03}},
        {"config_id": "cb_d5_lr05_i300_l2_12", "algorithm": "CatBoost", "early_stop": False, "params": {"depth": 5, "iterations": 300, "l2_leaf_reg": 12, "learning_rate": 0.05}},
    ],
    "mini_apartment_g1": [
        {"config_id": "phase2_ridge_baseline", "algorithm": "Ridge", "early_stop": False, "params": {"alpha": 30.0}},
        {"config_id": "ridge_a10", "algorithm": "Ridge", "early_stop": False, "params": {"alpha": 10.0}},
        {"config_id": "ridge_a100", "algorithm": "Ridge", "early_stop": False, "params": {"alpha": 100.0}},
        {"config_id": "phase2_cb_baseline", "algorithm": "CatBoost", "early_stop": False, "params": {"depth": 7, "iterations": 320, "l2_leaf_reg": 10, "learning_rate": 0.035}},
        {"config_id": "cb_d5_lr035_i400_l2_12_es", "algorithm": "CatBoost", "early_stop": True, "params": {"depth": 5, "iterations": 400, "l2_leaf_reg": 12, "learning_rate": 0.035}},
        {"config_id": "cb_d6_lr03_i450_l2_8_es", "algorithm": "CatBoost", "early_stop": True, "params": {"depth": 6, "iterations": 450, "l2_leaf_reg": 8, "learning_rate": 0.03}},
    ],
    "apartment": [
        {"config_id": "phase2_ridge_baseline", "algorithm": "Ridge", "early_stop": False, "params": {"alpha": 30.0}},
        {"config_id": "ridge_a10", "algorithm": "Ridge", "early_stop": False, "params": {"alpha": 10.0}},
        {"config_id": "ridge_a50", "algorithm": "Ridge", "early_stop": False, "params": {"alpha": 50.0}},
        {"config_id": "ridge_a100", "algorithm": "Ridge", "early_stop": False, "params": {"alpha": 100.0}},
        {"config_id": "phase2_cb_baseline", "algorithm": "CatBoost", "early_stop": False, "params": {"depth": 6, "iterations": 220, "l2_leaf_reg": 6, "learning_rate": 0.05}},
        {"config_id": "cb_d5_lr035_i450_l2_8_es", "algorithm": "CatBoost", "early_stop": True, "params": {"depth": 5, "iterations": 450, "l2_leaf_reg": 8, "learning_rate": 0.035}},
    ],
    "house": [
        {"config_id": "phase2_cb_baseline", "algorithm": "CatBoost", "early_stop": False, "params": {"depth": 6, "iterations": 220, "l2_leaf_reg": 6, "learning_rate": 0.05}},
        {"config_id": "cb_d4_lr04_i450_l2_8_es", "algorithm": "CatBoost", "early_stop": True, "params": {"depth": 4, "iterations": 450, "l2_leaf_reg": 8, "learning_rate": 0.04}},
        {"config_id": "cb_d5_lr035_i450_l2_10_es", "algorithm": "CatBoost", "early_stop": True, "params": {"depth": 5, "iterations": 450, "l2_leaf_reg": 10, "learning_rate": 0.035}},
        {"config_id": "cb_d6_lr03_i500_l2_12_es", "algorithm": "CatBoost", "early_stop": True, "params": {"depth": 6, "iterations": 500, "l2_leaf_reg": 12, "learning_rate": 0.03}},
        {"config_id": "cb_d7_lr03_i400_l2_15_es", "algorithm": "CatBoost", "early_stop": True, "params": {"depth": 7, "iterations": 400, "l2_leaf_reg": 15, "learning_rate": 0.03}},
    ],
}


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
        "underpred_pct": float(np.mean(err < 0) * 100),
        "overpred_pct": float(np.mean(err > 0) * 100),
        "within_10pct": float(np.mean(rel <= 0.10) * 100),
        "within_20pct": float(np.mean(rel <= 0.20) * 100),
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


def make_model(algo: str, params: dict[str, Any], cat_cols: list[str], num_cols: list[str], seed: int, loss_fn: str = "RMSE") -> Any:
    if algo == "CatBoost":
        return CatBoostRegressor(
            **params,
            loss_function=loss_fn,
            random_seed=seed,
            verbose=False,
            allow_writing_files=False,
            cat_features=cat_cols,
            thread_count=-1,
        )
    if algo == "Ridge":
        return Pipeline([
            ("prep", sklearn_preprocessor(cat_cols, num_cols, scale=True)),
            ("model", Ridge(**params)),
        ])
    raise ValueError(algo)


def prepare_frame(frame: pd.DataFrame, cat_cols: list[str], num_cols: list[str]) -> pd.DataFrame:
    out = frame[cat_cols + num_cols].copy()
    for col in cat_cols:
        out[col] = out[col].fillna("unknown").astype(str)
    for col in num_cols:
        out[col] = pd.to_numeric(out[col], errors="coerce")
    return out


def fit_and_predict(
    algo: str,
    params: dict[str, Any],
    early_stop: bool,
    tr_x: pd.DataFrame,
    y_tr: np.ndarray,
    g_tr: np.ndarray,
    va_x: pd.DataFrame,
    cat_cols: list[str],
    num_cols: list[str],
    seed: int,
    loss_fn: str = "RMSE",
) -> tuple[np.ndarray, float, float]:
    y_log_tr = np.log1p(y_tr)
    model = make_model(algo, params, cat_cols, num_cols, seed, loss_fn=loss_fn)

    t0 = time.perf_counter()
    if algo == "CatBoost" and early_stop:
        sub_splitter = GroupShuffleSplit(n_splits=1, test_size=0.15, random_state=seed)
        sub_tr, sub_es = next(sub_splitter.split(tr_x, groups=g_tr))
        model.fit(
            tr_x.iloc[sub_tr],
            y_log_tr[sub_tr],
            eval_set=(tr_x.iloc[sub_es], y_log_tr[sub_es]),
            early_stopping_rounds=40,
            verbose=False,
        )
    else:
        model.fit(tr_x, y_log_tr)
    train_s = time.perf_counter() - t0

    t1 = time.perf_counter()
    log_pred_va = np.asarray(model.predict(va_x), dtype=float)
    latency_ms = (time.perf_counter() - t1) / max(len(va_x), 1) * 1000.0
    return log_pred_va, train_s, latency_ms


def inner_oof_log_preds(
    algo: str,
    params: dict[str, Any],
    tr_x: pd.DataFrame,
    y_tr: np.ndarray,
    g_tr: np.ndarray,
    cat_cols: list[str],
    num_cols: list[str],
    seed: int,
) -> np.ndarray:
    """Compute strictly leak-free 3-fold inner OOF log predictions inside training fold."""
    y_log_tr = np.log1p(y_tr)
    oof_log = np.zeros(len(tr_x), dtype=float)
    gkf = GroupKFold(n_splits=3)
    for itr, iva in gkf.split(tr_x, y_log_tr, g_tr):
        m = make_model(algo, params, cat_cols, num_cols, seed)
        m.fit(tr_x.iloc[itr], y_log_tr[itr])
        oof_log[iva] = np.asarray(m.predict(tr_x.iloc[iva]), dtype=float)
    return oof_log


def summarize(rows: list[dict[str, Any]], group_keys: list[str], metric_cols: list[str]) -> list[dict[str, Any]]:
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
            rec[f"{col}_cv_pct"] = round(abs(std_v / mean_v) * 100, 2) if abs(mean_v) > 1e-9 else None
        out.append(rec)
    return out


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    df = pd.read_csv(DATASET_PATH)

    hp_fold_rows: list[dict[str, Any]] = []
    smear_fold_rows: list[dict[str, Any]] = []
    tail_rows: list[dict[str, Any]] = []

    # Cache segment outer dev splits & fold builders once per (segment, seed, fold)
    # so Priority 3 and Priority 4 run on identical folds cleanly.
    fold_cache: dict[tuple[str, int, int], dict[str, Any]] = {}

    for profile_id, label in SEGMENTS.items():
        seg_df = df.loc[df["property_type"].astype(str).eq(label)].copy().reset_index(drop=True)
        y_all = pd.to_numeric(seg_df["price_vnd"], errors="coerce").to_numpy(dtype=float)
        seg_groups = build_group_keys(seg_df).to_numpy(dtype=object)
        profile = V6_FOUNDATION_CONTRACT.profile(profile_id)
        cat_cols = list(profile.categorical_features)
        num_cols = list(profile.numerical_features) + list(profile.target_derived_features)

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

                builder = V6FeatureBuilderV31(profile_id=profile_id, oof_config=oof_cfg)
                tr_batch = builder.fit_transform_oof(train_raw, y_tr, g_tr)
                va_batch = builder.transform(valid_raw)

                tr_x = prepare_frame(tr_batch.frame, cat_cols, num_cols)
                va_x = prepare_frame(va_batch.frame, cat_cols, num_cols)

                fold_cache[(profile_id, seed, fold)] = {
                    "tr_x": tr_x,
                    "va_x": va_x,
                    "y_tr": y_tr,
                    "y_va": y_va,
                    "g_tr": g_tr,
                    "cat_cols": cat_cols,
                    "num_cols": num_cols,
                }

                # Priority 3: Hyperparameter tuning
                for cfg in TUNING_GRID[profile_id]:
                    log_pred_va, train_s, latency_ms = fit_and_predict(
                        cfg["algorithm"],
                        cfg["params"],
                        cfg["early_stop"],
                        tr_x,
                        y_tr,
                        g_tr,
                        va_x,
                        cat_cols,
                        num_cols,
                        seed,
                    )
                    pred_va = np.expm1(log_pred_va)
                    m = compute_metrics(y_va, pred_va)
                    hp_fold_rows.append({
                        "segment": profile_id,
                        "config_id": cfg["config_id"],
                        "algorithm": cfg["algorithm"],
                        "early_stop": cfg["early_stop"],
                        "params_json": json.dumps(cfg["params"], sort_keys=True),
                        "seed": seed,
                        "fold": fold,
                        **m,
                        "training_seconds": round(train_s, 4),
                        "latency_ms_per_row": round(latency_ms, 5),
                    })
        print(f"[Priority 3 Done] {profile_id}")

    # Summarize Priority 3 and pick best config per (segment, algorithm) for Smearing evaluation
    hp_metric_cols = ["mae_vnd", "medae_vnd", "rmse_vnd", "r2", "wape_pct", "bias_vnd", "underpred_pct", "overpred_pct", "within_10pct", "within_20pct", "training_seconds", "latency_ms_per_row"]
    hp_summary = summarize(hp_fold_rows, ["segment", "config_id", "algorithm", "early_stop", "params_json"], hp_metric_cols)
    pd.DataFrame(hp_summary).to_csv(OUT_DIR / "HYPERPARAMETER_RESULTS.csv", index=False, encoding="utf-8-sig")

    # Select best config per segment for Priority 4 Smearing (plus Ridge vs CatBoost in Apartment)
    best_cfgs: dict[str, list[dict[str, Any]]] = {}
    hp_sum_df = pd.DataFrame(hp_summary)
    for seg in SEGMENTS:
        sub = hp_sum_df[hp_sum_df["segment"] == seg].sort_values("mae_vnd_mean")
        if seg == "apartment":
            best_ridge = sub[sub["algorithm"] == "Ridge"].iloc[0]["config_id"]
            best_cb = sub[sub["algorithm"] == "CatBoost"].iloc[0]["config_id"]
            c_list = [c for c in TUNING_GRID[seg] if c["config_id"] in (best_ridge, best_cb)]
        elif seg == "mini_apartment_g1":
            best_ridge = sub[sub["algorithm"] == "Ridge"].iloc[0]["config_id"]
            best_cb = sub[sub["algorithm"] == "CatBoost"].iloc[0]["config_id"]
            c_list = [c for c in TUNING_GRID[seg] if c["config_id"] in (best_ridge, best_cb)]
        else:
            best_id = sub.iloc[0]["config_id"]
            c_list = [c for c in TUNING_GRID[seg] if c["config_id"] == best_id]
        best_cfgs[seg] = c_list

    # Priority 4: Smearing & High-Price Tail
    # First compute per-(seed, fold) pooled global smearing across all 4 segments' top-1 configs
    seg_fold_oof: dict[tuple[str, str, int, int], dict[str, Any]] = {}
    for seg, c_list in best_cfgs.items():
        for cfg in c_list:
            for seed in SEEDS:
                for fold in range(INNER_SPLITS):
                    fc = fold_cache[(seg, seed, fold)]
                    oof_log_tr = inner_oof_log_preds(
                        cfg["algorithm"],
                        cfg["params"],
                        fc["tr_x"],
                        fc["y_tr"],
                        fc["g_tr"],
                        fc["cat_cols"],
                        fc["num_cols"],
                        seed,
                    )
                    log_pred_va, _, _ = fit_and_predict(
                        cfg["algorithm"],
                        cfg["params"],
                        cfg["early_stop"],
                        fc["tr_x"],
                        fc["y_tr"],
                        fc["g_tr"],
                        fc["va_x"],
                        fc["cat_cols"],
                        fc["num_cols"],
                        seed,
                    )
                    log_resid_tr = np.log1p(fc["y_tr"]) - oof_log_tr
                    s_raw = float(np.mean(np.exp(np.clip(log_resid_tr, -3.0, 3.0))))
                    s_seg = float(np.clip(s_raw, 0.95, 1.35))

                    # Conditional smearing by predicted log-price tertiles on training fold
                    q33, q67 = np.quantile(oof_log_tr, [1/3, 2/3])
                    bins_tr = np.digitize(oof_log_tr, [q33, q67])
                    bins_va = np.digitize(log_pred_va, [q33, q67])
                    cond_factors = {}
                    for b in (0, 1, 2):
                        mask = bins_tr == b
                        if np.sum(mask) >= 20:
                            sb = float(np.mean(np.exp(np.clip(log_resid_tr[mask], -3.0, 3.0))))
                            cond_factors[b] = float(np.clip(sb, 0.95, 1.35))
                        else:
                            cond_factors[b] = s_seg

                    seg_fold_oof[(seg, cfg["config_id"], seed, fold)] = {
                        "oof_log_tr": oof_log_tr,
                        "log_pred_va": log_pred_va,
                        "log_resid_tr": log_resid_tr,
                        "s_seg": s_seg,
                        "cond_factors": cond_factors,
                        "bins_va": bins_va,
                    }

    # Global smearing per (seed, fold) using primary config of each segment
    global_smearing: dict[tuple[int, int], float] = {}
    for seed in SEEDS:
        for fold in range(INNER_SPLITS):
            all_exp_resids = []
            for seg in SEGMENTS:
                primary_id = best_cfgs[seg][0]["config_id"]
                lr = seg_fold_oof[(seg, primary_id, seed, fold)]["log_resid_tr"]
                all_exp_resids.append(np.exp(np.clip(lr, -3.0, 3.0)))
            global_smearing[(seed, fold)] = float(np.clip(np.mean(np.concatenate(all_exp_resids)), 0.95, 1.35))

    # Evaluate Smearing methods
    for seg, c_list in best_cfgs.items():
        for cfg in c_list:
            for seed in SEEDS:
                for fold in range(INNER_SPLITS):
                    fc = fold_cache[(seg, seed, fold)]
                    info = seg_fold_oof[(seg, cfg["config_id"], seed, fold)]
                    y_va = fc["y_va"]
                    base_pred = np.expm1(info["log_pred_va"])
                    s_glob = global_smearing[(seed, fold)]
                    s_seg = info["s_seg"]
                    cond_mult = np.array([info["cond_factors"][b] for b in info["bins_va"]], dtype=float)

                    methods = {
                        "original_expm1": base_pred,
                        "global_smearing": base_pred * s_glob,
                        "segment_smearing": base_pred * s_seg,
                        "conditional_smearing": base_pred * cond_mult,
                    }

                    # Apartment high-price tail: also evaluate CatBoost Quantile q=0.60 & Ridge Log-Linear Calibration
                    if seg == "apartment" and cfg["algorithm"] == "Ridge":
                        # Fit simple linear slope+intercept in log-space on training inner-OOF: log1p(y_tr) ~ a + b * oof_log_tr
                        slope, intercept = np.polyfit(info["oof_log_tr"], np.log1p(fc["y_tr"]), 1)
                        cal_log = intercept + slope * info["log_pred_va"]
                        cal_resid = np.log1p(fc["y_tr"]) - (intercept + slope * info["oof_log_tr"])
                        cal_smear = float(np.clip(np.mean(np.exp(np.clip(cal_resid, -3.0, 3.0))), 0.95, 1.35))
                        methods["log_linear_calib_smearing"] = np.expm1(cal_log) * cal_smear

                    if seg == "apartment" and cfg["algorithm"] == "CatBoost":
                        q_log, _, _ = fit_and_predict(
                            "CatBoost",
                            cfg["params"],
                            cfg["early_stop"],
                            fc["tr_x"],
                            fc["y_tr"],
                            fc["g_tr"],
                            fc["va_x"],
                            fc["cat_cols"],
                            fc["num_cols"],
                            seed,
                            loss_fn="Quantile:alpha=0.60",
                        )
                        methods["catboost_quantile_q60"] = np.expm1(q_log)

                    for m_name, pred in methods.items():
                        m = compute_metrics(y_va, pred)
                        smear_fold_rows.append({
                            "segment": seg,
                            "config_id": cfg["config_id"],
                            "algorithm": cfg["algorithm"],
                            "smearing_method": m_name,
                            "seed": seed,
                            "fold": fold,
                            **m,
                        })

                        # High-price tail tracking for Apartment & House
                        if seg in ("apartment", "house"):
                            if seg == "apartment":
                                bands = {
                                    "12-20m": (y_va >= 12_000_000) & (y_va <= 20_000_000),
                                    ">20m": y_va > 20_000_000,
                                    ">=15m_top10pct": y_va >= 15_000_000,
                                }
                            else:
                                bands = {
                                    "15-30m": (y_va >= 15_000_000) & (y_va <= 30_000_000),
                                    ">30m": y_va > 30_000_000,
                                    ">=20m": y_va >= 20_000_000,
                                }
                            for b_name, mask in bands.items():
                                if np.sum(mask) == 0:
                                    continue
                                bm = compute_metrics(y_va[mask], pred[mask])
                                tail_rows.append({
                                    "segment": seg,
                                    "config_id": cfg["config_id"],
                                    "algorithm": cfg["algorithm"],
                                    "smearing_method": m_name,
                                    "price_band": b_name,
                                    "seed": seed,
                                    "fold": fold,
                                    **bm,
                                })

    smear_metric_cols = ["mae_vnd", "medae_vnd", "rmse_vnd", "r2", "wape_pct", "bias_vnd", "underpred_pct", "overpred_pct", "within_10pct", "within_20pct"]
    smear_summary = summarize(smear_fold_rows, ["segment", "config_id", "algorithm", "smearing_method"], smear_metric_cols)
    pd.DataFrame(smear_summary).to_csv(OUT_DIR / "SMEARING_COMPARISON.csv", index=False, encoding="utf-8-sig")

    tail_summary = summarize(tail_rows, ["segment", "config_id", "algorithm", "smearing_method", "price_band"], ["n", "mae_vnd", "medae_vnd", "wape_pct", "bias_vnd", "underpred_pct"])
    pd.DataFrame(tail_summary).to_csv(OUT_DIR / "HIGH_PRICE_TAIL_ANALYSIS.csv", index=False, encoding="utf-8-sig")
    print("[Priority 4 Done] Saved SMEARING_COMPARISON.csv and HIGH_PRICE_TAIL_ANALYSIS.csv")


if __name__ == "__main__":
    main()
