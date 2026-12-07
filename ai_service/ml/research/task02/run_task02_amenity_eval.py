"""TASK 02 — Property-Type-Based Amenity Engineering Evaluation.

Research-only:
- Uses development split only from V6_PHASE2_SPLIT_MANIFEST.json.
- Never reads or uses final_test.
- Never modifies dataset, v6_foundation_3, v6_builder_v3_1, or production models.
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
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.metrics import r2_score
from sklearn.model_selection import GroupKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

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

AMENITY_COLS = (
    "has_ac",
    "has_water_heater",
    "has_parking",
    "has_wifi",
    "has_elevator",
    "has_balcony",
    "has_private_bathroom",
    "has_fingerprint",
    "has_loft",
    "free_hours",
    "has_washing_machine",
    "has_fridge",
)

EXTRACTION_SPECS = {
    "ext_private_bath": (
        r"\b(khép kín|khep kin|wc riêng|vệ sinh riêng|vs riêng|nvs riêng)\b",
        r"\b(wc chung|vệ sinh chung|vs chung|nvs chung|không khép kín|ko khép kín)\b",
    ),
    "ext_mezzanine": (
        r"\b(gác xép|gác xếp|gác lửng|có gác)\b",
        r"\b(không gác|ko gác)\b",
    ),
    "ext_kitchen": (
        r"\b(tủ bếp|kệ bếp|bếp từ|bếp riêng|nấu ăn)\b",
        r"\b(không nấu ăn|ko nấu ăn|cấm nấu)\b",
    ),
    "ext_furn_full": (
        r"\b(full đồ|full nội thất|đầy đủ nội thất|đủ đồ|nội thất đầy đủ)\b",
        r"\b(không nội thất|ko nội thất|nhà trống không đồ)\b",
    ),
}


def extract_tri(text: object, pos_pat: str, neg_pat: str | None) -> float:
    if not isinstance(text, str) or not text.strip():
        return -1.0
    t = text.lower()
    if neg_pat and re.search(neg_pat, t):
        return 0.0
    if re.search(pos_pat, t):
        return 1.0
    return -1.0


def add_extracted_features(df: pd.DataFrame) -> tuple[pd.DataFrame, list[str]]:
    out = df.copy()
    ext_cols: list[str] = []
    for name, (pos_pat, neg_pat) in EXTRACTION_SPECS.items():
        out[name] = out["raw_title"].apply(lambda x: extract_tri(x, pos_pat, neg_pat)).astype(float)
        ext_cols.append(name)
    # Fill explicit missing values in existing columns only when raw_title has explicit 1/0 evidence
    if "has_private_bathroom" in out.columns:
        mask = out["has_private_bathroom"].isna() & (out["ext_private_bath"] >= 0)
        out.loc[mask, "has_private_bathroom"] = out.loc[mask, "ext_private_bath"]
    if "has_loft" in out.columns:
        mask = out["has_loft"].isna() & (out["ext_mezzanine"] >= 0)
        out.loc[mask, "has_loft"] = out.loc[mask, "ext_mezzanine"]
    return out, ext_cols


def apply_imputation(
    x_tr: pd.DataFrame,
    x_va: pd.DataFrame,
    raw_tr: pd.DataFrame,
    raw_va: pd.DataFrame,
    mode: str,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Impute UNKNOWN (NaN) in has_* numeric columns using ONLY training fold (segment, furniture_level) stats."""
    x_tr = x_tr.copy()
    x_va = x_va.copy()
    fl_tr = raw_tr["furniture_level"].fillna("unknown").astype(str).to_numpy()
    fl_va = raw_va["furniture_level"].fillna("unknown").astype(str).to_numpy()
    present_cols = [c for c in AMENITY_COLS if c in x_tr.columns]

    for col in present_cols:
        tr_vals = pd.to_numeric(x_tr[col], errors="coerce")
        va_vals = pd.to_numeric(x_va[col], errors="coerce")
        # Compute mention rate P(col==1 | furniture_level) on training fold only (never using price!)
        rates: dict[str, float] = {}
        global_rate = float((tr_vals == 1).mean())
        for fl_val in np.unique(fl_tr):
            m = fl_tr == fl_val
            rates[fl_val] = float((tr_vals[m] == 1).mean()) if m.sum() >= 5 else global_rate

        if mode == "prob_impute":
            tr_fill = np.array([rates.get(f, global_rate) for f in fl_tr], dtype=float)
            va_fill = np.array([rates.get(f, global_rate) for f in fl_va], dtype=float)
            x_tr[col] = np.where(tr_vals.isna(), tr_fill, tr_vals)
            x_va[col] = np.where(va_vals.isna(), va_fill, va_vals)
        elif mode == "group_default":
            # Conservative rule: >=0.85 under 'Nội thất đầy đủ' -> 1.0; <0.20 under 'Không nội thất' -> 0.0; else keep NaN
            def _default_val(fl_val: str) -> float:
                r = rates.get(fl_val, global_rate)
                if fl_val == "Nội thất đầy đủ" and r >= 0.85:
                    return 1.0
                if fl_val == "Không nội thất" and r < 0.20:
                    return 0.0
                return np.nan

            tr_fill = np.array([_default_val(f) for f in fl_tr], dtype=float)
            va_fill = np.array([_default_val(f) for f in fl_va], dtype=float)
            x_tr[col] = np.where(tr_vals.isna(), tr_fill, tr_vals)
            x_va[col] = np.where(va_vals.isna(), va_fill, va_vals)
    return x_tr, x_va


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
    assert hashlib.sha256(DATA.read_bytes()).hexdigest() == HASH, "Dataset SHA256 mismatch"
    df_all = pd.read_csv(DATA, low_memory=False)
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))

    rows: list[dict] = []
    oof_cfg = GroupOOFConfig(
        group_cols=("property_type", "district"),
        n_splits=5,
        smoothing=8.0,
        seed=42,
        min_train_groups=5,
    )

    variants = ("v0_baseline", "v1_extract_keep_unk", "v2_prob_impute", "v3_group_default")
    t_start = time.perf_counter()

    for profile in SEGMENTS:
        assigns = manifest["segments"][profile]["assignments"]
        dev_ids = [x["row_id"] for x in assigns if x["partition"] == "development"]
        d_raw = df_all.loc[dev_ids].copy().reset_index(drop=True)
        d_ext, ext_cols = add_extracted_features(d_raw)
        y = d_raw["price_vnd"].to_numpy(float)
        groups = build_group_keys(d_raw).to_numpy(object)

        p = V6_FOUNDATION_CONTRACT.profile(profile)
        cat_cols = list(p.categorical_features)
        base_num_cols = list(p.numerical_features + p.target_derived_features)

        for seed in SEEDS:
            gkf = GroupKFold(n_splits=3)
            for fold, (tr_idx, va_idx) in enumerate(gkf.split(d_raw, y, groups)):
                assert set(groups[tr_idx]).isdisjoint(set(groups[va_idx])), "Group leakage detected"
                y_tr, y_va = y[tr_idx], y[va_idx]
                log_y_tr = np.log1p(y_tr)

                # Build baseline V6 features once per (profile, seed, fold)
                b0 = V6FeatureBuilderV31(profile_id=profile, oof_config=oof_cfg)
                x0_tr = b0.fit_transform_oof(d_raw.iloc[tr_idx], y_tr, groups[tr_idx]).frame.copy()
                x0_va = b0.transform(d_raw.iloc[va_idx]).frame.copy()

                # Build extracted-amenity features (still using V6FeatureBuilderV31 for base features)
                b1 = V6FeatureBuilderV31(profile_id=profile, oof_config=oof_cfg)
                x1_tr = b1.fit_transform_oof(d_ext.iloc[tr_idx], y_tr, groups[tr_idx]).frame.copy()
                x1_va = b1.transform(d_ext.iloc[va_idx]).frame.copy()
                for ec in ext_cols:
                    x1_tr[ec] = d_ext.iloc[tr_idx][ec].to_numpy(float)
                    x1_va[ec] = d_ext.iloc[va_idx][ec].to_numpy(float)

                for variant in variants:
                    if variant == "v0_baseline":
                        x_tr, x_va = x0_tr, x0_va
                        num_cols = base_num_cols
                    elif variant == "v1_extract_keep_unk":
                        x_tr, x_va = x1_tr, x1_va
                        num_cols = base_num_cols + ext_cols
                    elif variant == "v2_prob_impute":
                        x_tr, x_va = apply_imputation(
                            x1_tr, x1_va, d_ext.iloc[tr_idx], d_ext.iloc[va_idx], mode="prob_impute"
                        )
                        num_cols = base_num_cols + ext_cols
                    else:
                        x_tr, x_va = apply_imputation(
                            x1_tr, x1_va, d_ext.iloc[tr_idx], d_ext.iloc[va_idx], mode="group_default"
                        )
                        num_cols = base_num_cols + ext_cols

                    # CatBoost evaluation
                    t0 = time.perf_counter()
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
                    cb.fit(
                        prep_catboost(x_tr, cat_cols, num_cols),
                        log_y_tr,
                        cat_features=cat_cols,
                    )
                    pred = np.expm1(cb.predict(prep_catboost(x_va, cat_cols, num_cols)))
                    dt = time.perf_counter() - t0
                    rows.append(
                        {
                            "segment": profile,
                            "algorithm": "CatBoost",
                            "variant": variant,
                            "seed": seed,
                            "fold": fold,
                            "train_seconds": round(dt, 3),
                            **compute_metrics(y_va, pred),
                        }
                    )

                    # Also evaluate Ridge(alpha=10.0) on Apartment (current production leader)
                    if profile == "apartment":
                        t1 = time.perf_counter()
                        pre = ColumnTransformer(
                            transformers=[
                                (
                                    "cat",
                                    Pipeline(
                                        [
                                            ("imp", SimpleImputer(strategy="constant", fill_value="unknown")),
                                            ("ohe", OneHotEncoder(handle_unknown="ignore")),
                                        ]
                                    ),
                                    cat_cols,
                                ),
                                (
                                    "num",
                                    Pipeline(
                                        [
                                            ("imp", SimpleImputer(strategy="median")),
                                            ("sc", StandardScaler()),
                                        ]
                                    ),
                                    num_cols,
                                ),
                            ]
                        )
                        ridge = Pipeline([("pre", pre), ("reg", Ridge(alpha=10.0))])
                        ridge.fit(x_tr[cat_cols + num_cols], log_y_tr)
                        r_pred = np.expm1(ridge.predict(x_va[cat_cols + num_cols]))
                        dt_r = time.perf_counter() - t1
                        rows.append(
                            {
                                "segment": profile,
                                "algorithm": "Ridge_a10",
                                "variant": variant,
                                "seed": seed,
                                "fold": fold,
                                "train_seconds": round(dt_r, 3),
                                **compute_metrics(y_va, r_pred),
                            }
                        )

    res_df = pd.DataFrame(rows)
    res_df.to_csv(OUT / "fold_results.csv", index=False)

    summary = (
        res_df.groupby(["segment", "algorithm", "variant"], sort=False)[
            [
                "mae_vnd",
                "wape_pct",
                "rmse_vnd",
                "r2",
                "bias_vnd",
                "underpred_pct",
                "within_10pct",
                "within_20pct",
                "within_30pct",
            ]
        ]
        .agg(["mean", "std"])
        .round(4)
    )
    summary.columns = [f"{a}_{b}" for a, b in summary.columns]
    summary.reset_index().to_csv(OUT / "summary.csv", index=False)

    meta = {
        "task": "TASK_02_PROPERTY_TYPE_AMENITY_ENGINEERING",
        "dataset_sha256": HASH,
        "contract": "v6_foundation_3",
        "builder": "v6_builder_v3_1",
        "final_holdout_used": False,
        "seeds": list(SEEDS),
        "n_splits": 3,
        "total_evals": int(len(res_df)),
        "total_seconds": round(time.perf_counter() - t_start, 2),
    }
    (OUT / "experiment_metadata.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print(f"TASK02_EVAL_PASS evals={len(res_df)} elapsed={meta['total_seconds']}s")


if __name__ == "__main__":
    main()
