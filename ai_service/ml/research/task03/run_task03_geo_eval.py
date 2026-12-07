"""TASK 03 — Geographic Feature Engineering Evaluation.

Research-only:
- Uses development split only from V6_PHASE2_SPLIT_MANIFEST.json.
- Never reads or uses final_test.
- Never modifies dataset, v6_foundation_3, v6_builder_v3_1, or production models.
- Explicitly marks representative centroids (`is_ward_centroid`) because true
  property-level latitude/longitude do not exist in clean_dataset_v6_trusted.csv.
"""
from __future__ import annotations

import hashlib
import json
import math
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

from ml.config.geo_constants import DISTRICT_COORDS, UNI_CLUSTERS, WARD_COORDS
from ml.features.v6_builder_v3_1 import V6FeatureBuilderV31
from ml.features.v6_contract import V6_FOUNDATION_CONTRACT
from ml.features.v6_group_oof import GroupOOFConfig, build_group_keys

DATA = ROOT / "data/processed/clean_dataset_v6_trusted.csv"
MANIFEST = ROOT / "ml/reports/v6_phase2/run_20261127_03/V6_PHASE2_SPLIT_MANIFEST.json"
OUT = ROOT / "ml/research/task03"
HASH = "dab50488d8ecee71278c2bc045b833a7b07e06f8dbb7463bf0dc54b1a9146903"

SEEDS = (42, 2025, 2026, 7777, 20261126)
SEGMENTS = ("room", "mini_apartment_g1", "apartment", "house")

HOAN_KIEM_CENTER = (21.0285, 105.8542)
WEST_CBD_HUB = (21.0168, 105.7840)       # Keangnam / Me Tri / My Dinh office hub
CAU_GIAY_HUB = (21.0307, 105.7980)       # Duy Tan / Cau Giay IT-office hub
TRANSIT_HUBS = {
    "bx_my_dinh": (21.0284, 105.7785),
    "bx_giap_bat": (20.9806, 105.8414),
    "ga_ha_noi": (21.0243, 105.8412),
    "ga_cat_linh": (21.0283, 105.8266),
    "nga_tu_so": (21.0033, 105.8205),
}


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2.0 * r * math.asin(math.sqrt(a))


def strip_ward(w: object) -> str:
    if not isinstance(w, str):
        return ""
    return re.sub(r"^(phường|xã|thị trấn)\s+", "", w.strip(), flags=re.I)


def build_geo_candidates(df: pd.DataFrame) -> pd.DataFrame:
    out = pd.DataFrame(index=df.index)
    lats, lons, is_ward_c = [], [], []
    for _, r in df.iterrows():
        d = str(r.get("district", "")).strip()
        w = strip_ward(r.get("ward", ""))
        key = f"{d}||{w}"
        if key in WARD_COORDS:
            lat, lon = WARD_COORDS[key]
            wc = 1.0
        elif d in DISTRICT_COORDS:
            lat, lon = DISTRICT_COORDS[d]
            wc = 0.0
        else:
            lat, lon = HOAN_KIEM_CENTER
            wc = 0.0
        lats.append(lat)
        lons.append(lon)
        is_ward_c.append(wc)

    out["centroid_lat"] = np.array(lats, dtype=float)
    out["centroid_lon"] = np.array(lons, dtype=float)
    out["is_ward_centroid"] = np.array(is_ward_c, dtype=float)

    out["dist_hoan_kiem_km"] = [
        haversine_km(la, lo, *HOAN_KIEM_CENTER) for la, lo in zip(lats, lons)
    ]
    out["dist_west_cbd_km"] = [
        haversine_km(la, lo, *WEST_CBD_HUB) for la, lo in zip(lats, lons)
    ]
    out["dist_cau_giay_hub_km"] = [
        haversine_km(la, lo, *CAU_GIAY_HUB) for la, lo in zip(lats, lons)
    ]

    uni_pts = list(UNI_CLUSTERS.values())
    dist_uni, cnt_uni_3km = [], []
    for la, lo in zip(lats, lons):
        ds = [haversine_km(la, lo, ula, ulo) for ula, ulo in uni_pts]
        dist_uni.append(min(ds))
        cnt_uni_3km.append(float(sum(1 for d in ds if d <= 3.0)))
    out["dist_nearest_uni_km"] = np.array(dist_uni, dtype=float)
    out["uni_count_3km"] = np.array(cnt_uni_3km, dtype=float)

    tr_pts = list(TRANSIT_HUBS.values())
    out["dist_nearest_transit_km"] = [
        min(haversine_km(la, lo, tla, tlo) for tla, tlo in tr_pts)
        for la, lo in zip(lats, lons)
    ]

    rt = df["raw_title"].fillna("").astype(str).str.lower()
    out["rt_near_uni"] = rt.str.contains(
        r"đại học|đh |bách khoa|ktqd|kinh tế quốc dân|quốc gia|sư phạm|ngoại thương|thủy lợi|công nghiệp|bưu chính|phenikaa|fpt|thương mại|kiến trúc|mỏ địa chất",
        regex=True,
    ).astype(float)
    out["rt_near_transit"] = rt.str.contains(
        r"bến xe|ga hà nội|metro|tàu điện|cát linh|nhổn|vành đai|ngã tư sở",
        regex=True,
    ).astype(float)
    out["rt_near_amenity"] = rt.str.contains(
        r"gần hồ|view hồ|công viên|bệnh viện|vincom|aeon|big c|lotte|siêu thị|chợ",
        regex=True,
    ).astype(float)
    out["rt_kdt_cbd"] = rt.str.contains(
        r"kđt|khu đô thị|vinhomes|smart city|ocean park|times city|royal city|ciputra|starlake|keangnam",
        regex=True,
    ).astype(float)
    return out


GROUP_COLS = {
    "g0_baseline": [],
    "g1_centroid_micro": ["centroid_lat", "centroid_lon", "is_ward_centroid", "dist_hoan_kiem_km"],
    "g2_university_prox": ["dist_nearest_uni_km", "uni_count_3km", "rt_near_uni"],
    "g3_center_economic": ["dist_hoan_kiem_km", "dist_west_cbd_km", "dist_cau_giay_hub_km", "rt_kdt_cbd"],
    "g4_transport_amenity": ["dist_nearest_transit_km", "rt_near_transit", "rt_near_amenity"],
    "g5_combined": [
        "centroid_lat", "centroid_lon", "is_ward_centroid",
        "dist_hoan_kiem_km", "dist_west_cbd_km", "dist_cau_giay_hub_km", "rt_kdt_cbd",
        "dist_nearest_uni_km", "uni_count_3km", "rt_near_uni",
        "dist_nearest_transit_km", "rt_near_transit", "rt_near_amenity",
    ],
}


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
        "medae_vnd": float(np.median(ae)),
        "rmse_vnd": float(np.sqrt(np.mean(e**2))),
        "wape_pct": float(ae.sum() / np.abs(y).sum() * 100.0),
        "r2": float(r2_score(y, p)) if np.unique(y).size > 1 else None,
        "bias_vnd": float(e.mean()),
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

    rows: list[dict] = []
    t_start = time.perf_counter()

    for profile in SEGMENTS:
        assigns = manifest["segments"][profile]["assignments"]
        dev_ids = [x["row_id"] for x in assigns if x["partition"] == "development"]
        d_raw = df_all.loc[dev_ids].copy().reset_index(drop=True)
        geo_df = build_geo_candidates(d_raw)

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

                for col in geo_df.columns:
                    x_tr_base[col] = geo_df.iloc[tr_idx][col].to_numpy(float)
                    x_va_base[col] = geo_df.iloc[va_idx][col].to_numpy(float)

                for gname, add_cols in GROUP_COLS.items():
                    num_cols = base_num_cols + add_cols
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
                    rows.append(
                        {
                            "segment": profile,
                            "algorithm": "CatBoost",
                            "variant": gname,
                            "seed": seed,
                            "fold": fold,
                            **compute_metrics(y_va, pred),
                        }
                    )

                    if profile == "apartment":
                        pre = ColumnTransformer(
                            transformers=[
                                (
                                    "cat",
                                    Pipeline([("imp", SimpleImputer(strategy="constant", fill_value="unknown")), ("ohe", OneHotEncoder(handle_unknown="ignore"))]),
                                    cat_cols,
                                ),
                                (
                                    "num",
                                    Pipeline([("imp", SimpleImputer(strategy="median")), ("sc", StandardScaler())]),
                                    num_cols,
                                ),
                            ]
                        )
                        ridge = Pipeline([("pre", pre), ("reg", Ridge(alpha=10.0))])
                        ridge.fit(x_tr_base[cat_cols + num_cols], log_y_tr)
                        r_pred = np.expm1(ridge.predict(x_va_base[cat_cols + num_cols]))
                        rows.append(
                            {
                                "segment": profile,
                                "algorithm": "Ridge_a10",
                                "variant": gname,
                                "seed": seed,
                                "fold": fold,
                                **compute_metrics(y_va, r_pred),
                            }
                        )

    res_df = pd.DataFrame(rows)
    res_df.to_csv(OUT / "fold_results.csv", index=False)

    summary = (
        res_df.groupby(["segment", "algorithm", "variant"], sort=False)[
            ["mae_vnd", "medae_vnd", "rmse_vnd", "wape_pct", "r2", "bias_vnd", "within_10pct", "within_20pct", "within_30pct"]
        ]
        .agg(["mean", "std"])
        .round(4)
    )
    summary.columns = [f"{a}_{b}" for a, b in summary.columns]
    summary.reset_index().to_csv(OUT / "summary.csv", index=False)

    meta = {
        "task": "TASK_03_GEOGRAPHIC_FEATURE_ENGINEERING",
        "dataset_sha256": HASH,
        "final_holdout_used": False,
        "total_evals": int(len(res_df)),
        "elapsed_seconds": round(time.perf_counter() - t_start, 2),
    }
    (OUT / "experiment_metadata.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print(f"TASK03_PASS evals={len(res_df)} elapsed={meta['elapsed_seconds']}s")


if __name__ == "__main__":
    main()
