"""TASK 02.1 — Bedroom Furniture & Bathroom Feature Importance.

Research-only:
- Evaluates literal has_bed / has_bathroom (from explicit evidence only, no fake data)
  AND existing bed/bath contract features (bedrooms, bathrooms, has_private_bathroom, area_per_bedroom).
- 5 seeds x 3 GroupKFold on development split only.
- Saves results strictly inside ml/research/task02/.
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
from catboost import CatBoostRegressor
from sklearn.metrics import r2_score
from sklearn.model_selection import GroupKFold

ROOT = Path(__file__).resolve().parents[3]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from ml.features.v6_builder_v3_1 import V6FeatureBuilderV31
from ml.features.v6_contract import V6_FOUNDATION_CONTRACT
from ml.features.v6_group_oof import GroupOOFConfig, build_group_keys

DATA = ROOT / "data/processed/clean_dataset_v6_trusted.csv"
MANIFEST = ROOT / "ml/reports/v6_phase2/run_20261127_03/V6_PHASE2_SPLIT_MANIFEST.json"
OUT = ROOT / "ml/research/task02"
HASH = "dab50488d8ecee71278c2bc045b833a7b07e06f8dbb7463bf0dc54b1a9146903"

SEEDS = (42, 2025, 2026, 7777, 20261126)
SEGMENTS = ("room", "mini_apartment_g1", "apartment", "house")
EXISTING_BED_BATH = ("bedrooms", "bathrooms", "has_private_bathroom", "area_per_bedroom")


def extract_has_bed(df: pd.DataFrame) -> np.ndarray:
    """Explicit mention of bed in raw_title only; never infer from 'full noi that'."""
    rt = df["raw_title"].fillna("").astype(str).str.lower()
    pos = rt.str.contains(r"\b(?:giường|có giường|giuong)\b", regex=True)
    neg = rt.str.contains(r"\b(?:không giường|ko giường)\b", regex=True)
    out = np.full(len(df), np.nan, dtype=float)
    out[pos.to_numpy()] = 1.0
    out[neg.to_numpy()] = 0.0
    return out


def extract_has_bathroom(df: pd.DataFrame) -> np.ndarray:
    """Explicit bathroom evidence from bathrooms>=1, has_private_bathroom==1, or raw_title."""
    rt = df["raw_title"].fillna("").astype(str).str.lower()
    pos_rt = rt.str.contains(
        r"\b(?:khép kín|khep kin|wc riêng|vệ sinh riêng|vs riêng|nvs riêng|wc|nhà vệ sinh|phòng tắm|toilet)\b",
        regex=True,
    )
    baths = pd.to_numeric(df["bathrooms"], errors="coerce")
    priv = pd.to_numeric(df["has_private_bathroom"], errors="coerce")
    out = np.full(len(df), np.nan, dtype=float)
    pos = (baths >= 1).fillna(False) | (priv == 1).fillna(False) | pos_rt
    neg = (baths == 0).fillna(False)
    out[pos.to_numpy()] = 1.0
    out[neg.to_numpy()] = 0.0
    return out


def prep_catboost(x: pd.DataFrame, cat: list[str], num: list[str]) -> pd.DataFrame:
    out = x[cat + num].copy()
    for c in cat:
        out[c] = out[c].fillna("unknown").astype(str)
    for c in num:
        out[c] = pd.to_numeric(out[c], errors="coerce")
    return out


def compute_metrics(y: np.ndarray, p: np.ndarray) -> dict[str, float | None]:
    y = np.asarray(y, float)
    p = np.asarray(p, float)
    e = p - y
    ae = np.abs(e)
    r = ae / np.where(y != 0, np.abs(y), np.nan)
    return {
        "mae_vnd": float(ae.mean()),
        "wape_pct": float(ae.sum() / np.abs(y).sum() * 100.0),
        "rmse_vnd": float(np.sqrt(np.mean(e**2))),
        "r2": float(r2_score(y, p)) if np.unique(y).size > 1 else None,
        "bias_vnd": float(e.mean()),
        "underpred_pct": float((e < 0).mean() * 100.0),
        "within_10pct": float((r <= 0.10).mean() * 100.0),
        "within_20pct": float((r <= 0.20).mean() * 100.0),
        "within_30pct": float((r <= 0.30).mean() * 100.0),
    }


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    assert hashlib.sha256(DATA.read_bytes()).hexdigest() == HASH
    df_all = pd.read_csv(DATA, low_memory=False)
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))

    oof_cfg = GroupOOFConfig(
        group_cols=("property_type", "district"),
        n_splits=5,
        smoothing=8.0,
        seed=42,
        min_train_groups=5,
    )

    ablation_rows: list[dict] = []
    importance_rows: list[dict] = []
    t_start = time.perf_counter()

    for profile in SEGMENTS:
        assigns = manifest["segments"][profile]["assignments"]
        dev_ids = [x["row_id"] for x in assigns if x["partition"] == "development"]
        d_raw = df_all.loc[dev_ids].copy().reset_index(drop=True)
        has_bed_all = extract_has_bed(d_raw)
        has_bath_all = extract_has_bathroom(d_raw)

        y = d_raw["price_vnd"].to_numpy(float)
        groups = build_group_keys(d_raw).to_numpy(object)
        p = V6_FOUNDATION_CONTRACT.profile(profile)
        cat_cols = list(p.categorical_features)
        base_num_cols = list(p.numerical_features + p.target_derived_features)

        for seed in SEEDS:
            gkf = GroupKFold(n_splits=3)
            for fold, (tr_idx, va_idx) in enumerate(gkf.split(d_raw, y, groups)):
                y_tr, y_va = y[tr_idx], y[va_idx]
                log_y_tr = np.log1p(y_tr)

                b = V6FeatureBuilderV31(profile_id=profile, oof_config=oof_cfg)
                x_tr_base = b.fit_transform_oof(d_raw.iloc[tr_idx], y_tr, groups[tr_idx]).frame.copy()
                x_va_base = b.transform(d_raw.iloc[va_idx]).frame.copy()

                x_tr_base["has_bed"] = has_bed_all[tr_idx]
                x_va_base["has_bed"] = has_bed_all[va_idx]
                x_tr_base["has_bathroom"] = has_bath_all[tr_idx]
                x_va_base["has_bathroom"] = has_bath_all[va_idx]

                variants = {
                    "A_baseline": base_num_cols,
                    "B_plus_has_bed": base_num_cols + ["has_bed"],
                    "C_plus_has_bathroom": base_num_cols + ["has_bathroom"],
                    "D_plus_both": base_num_cols + ["has_bed", "has_bathroom"],
                    "E_drop_existing_bed_bath": [c for c in base_num_cols if c not in EXISTING_BED_BATH],
                }

                for vname, num_cols in variants.items():
                    tx = prep_catboost(x_tr_base, cat_cols, num_cols)
                    vx = prep_catboost(x_va_base, cat_cols, num_cols)
                    cb = CatBoostRegressor(
                        depth=5,
                        iterations=400,
                        learning_rate=0.04,
                        l2_leaf_reg=12,
                        loss_function="RMSE",
                        random_seed=seed,
                        verbose=False,
                        allow_writing_files=False,
                        thread_count=-1,
                    )
                    cb.fit(tx, log_y_tr, cat_features=cat_cols)
                    pred = np.expm1(cb.predict(vx))
                    m = compute_metrics(y_va, pred)
                    ablation_rows.append(
                        {
                            "segment": profile,
                            "variant": vname,
                            "seed": seed,
                            "fold": fold,
                            **m,
                        }
                    )

                    # Feature importance & Permutation importance for D_plus_both (has_bed, has_bathroom + existing)
                    if vname == "D_plus_both":
                        fi_vals = cb.get_feature_importance()
                        feat_names = list(tx.columns)
                        fi_map = dict(zip(feat_names, fi_vals))
                        base_mae = m["mae_vnd"]
                        rng = np.random.default_rng(seed * 100 + fold)
                        target_feats = [
                            "has_bed",
                            "has_bathroom",
                            "bedrooms",
                            "bathrooms",
                            "has_private_bathroom",
                            "area_per_bedroom",
                        ]
                        for tf in target_feats:
                            if tf not in vx.columns:
                                continue
                            deltas = []
                            for _ in range(5):
                                vx_perm = vx.copy()
                                vx_perm[tf] = rng.permutation(vx_perm[tf].to_numpy())
                                p_perm = np.expm1(cb.predict(vx_perm))
                                deltas.append(float(np.abs(p_perm - y_va).mean() - base_mae))
                            importance_rows.append(
                                {
                                    "segment": profile,
                                    "seed": seed,
                                    "fold": fold,
                                    "feature": tf,
                                    "catboost_fi": float(fi_map.get(tf, 0.0)),
                                    "perm_mae_delta_vnd": float(np.mean(deltas)),
                                }
                            )

    ab_df = pd.DataFrame(ablation_rows)
    ab_df.to_csv(OUT / "task02_1_ablation_folds.csv", index=False)

    imp_df = pd.DataFrame(importance_rows)
    imp_df.to_csv(OUT / "task02_1_feature_importance.csv", index=False)

    ab_sum = (
        ab_df.groupby(["segment", "variant"], sort=False)[
            ["mae_vnd", "wape_pct", "rmse_vnd", "r2", "bias_vnd", "within_10pct", "within_20pct", "within_30pct"]
        ]
        .agg(["mean", "std"])
        .round(4)
    )
    ab_sum.columns = [f"{a}_{b}" for a, b in ab_sum.columns]
    ab_sum.reset_index().to_csv(OUT / "task02_1_ablation_summary.csv", index=False)

    print(f"TASK02_1_PASS evals={len(ab_df)} elapsed={time.perf_counter()-t_start:.2f}s")


if __name__ == "__main__":
    main()
