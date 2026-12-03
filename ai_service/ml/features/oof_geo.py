"""Shared feature engineering: OOF Target Encoding, PPM, WardGeo, UniDist, and evaluation metrics."""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.metrics import mean_absolute_error, mean_squared_error, median_absolute_error, r2_score
from sklearn.model_selection import KFold

from ml.config.geo_constants import DISTRICT_COORDS, UNI_CLUSTERS, WARD_COORDS

RANDOM_SEED = 42

AMENITY_COLS = [
    "has_ac", "has_water_heater", "has_parking", "has_wifi",
    "has_elevator", "has_balcony", "has_private_bathroom",
    "has_fingerprint", "has_loft", "free_hours",
    "has_washing_machine", "has_fridge",
]

GEO_UNI_COLS = [
    "dist_lat", "dist_lon", "km_to_center", "km_to_caugiay",
    "km_to_nearest_uni", "km_to_bk_ktqd", "km_to_dhqg_sp", "km_to_ptit_hadong",
]


def compute_oof_stat(train_df, train_target, test_df, group_cols, m_smooth=8.0, seed=RANDOM_SEED):
    k_tr = train_df[group_cols].astype(str).agg("||".join, axis=1)
    k_te = test_df[group_cols].astype(str).agg("||".join, axis=1)
    global_mean = float(np.mean(train_target))
    oof = np.zeros(len(train_df), dtype=float)
    kf = KFold(n_splits=5, shuffle=True, random_state=seed)

    for tr_idx, val_idx in kf.split(train_df):
        f_tr_k = k_tr.iloc[tr_idx]
        f_tr_y = pd.Series(train_target[tr_idx], index=f_tr_k.index)
        stats = f_tr_y.groupby(f_tr_k).agg(["count", "mean"])
        smooth = (stats["count"] * stats["mean"] + m_smooth * global_mean) / (stats["count"] + m_smooth)
        oof[val_idx] = k_tr.iloc[val_idx].map(smooth).fillna(global_mean).values

    f_all_y = pd.Series(train_target, index=k_tr.index)
    stats_all = f_all_y.groupby(k_tr).agg(["count", "mean"])
    smooth_all = (stats_all["count"] * stats_all["mean"] + m_smooth * global_mean) / (stats_all["count"] + m_smooth)
    te = k_te.map(smooth_all).fillna(global_mean).values
    lookup_map = smooth_all.to_dict()
    return oof, te, lookup_map, global_mean


def build_features(X_tr, y_tr_arr, X_te, mode, seed=RANDOM_SEED):
    X_tr = X_tr.copy()
    X_te = X_te.copy()
    y_tr_log = np.log1p(y_tr_arr)
    y_tr_log_ppm = np.log(y_tr_arr / np.maximum(X_tr["area_m2"].values, 1.0))

    te_dist_tr, te_dist_te, te_dist_map, global_mean_log = compute_oof_stat(
        X_tr, y_tr_log, X_te, ["property_type", "district"], 8.0, seed=seed
    )
    te_ward_tr, te_ward_te, te_ward_map, _ = compute_oof_stat(
        X_tr, y_tr_log, X_te, ["property_type", "district", "ward"], 6.0, seed=seed
    )
    ppm_dist_tr, ppm_dist_te, ppm_dist_map, global_mean_ppm = compute_oof_stat(
        X_tr, y_tr_log_ppm, X_te, ["property_type", "district"], 8.0, seed=seed
    )
    ppm_ward_tr, ppm_ward_te, ppm_ward_map, _ = compute_oof_stat(
        X_tr, y_tr_log_ppm, X_te, ["property_type", "district", "ward"], 6.0, seed=seed
    )

    for df_part, td, tw, pd_, pw in [
        (X_tr, te_dist_tr, te_ward_tr, ppm_dist_tr, ppm_ward_tr),
        (X_te, te_dist_te, te_ward_te, ppm_dist_te, ppm_ward_te),
    ]:
        df_part["te_type_district"] = td
        df_part["te_type_dist_ward"] = tw
        df_part["oof_ppm_dist"] = pd_
        df_part["oof_ppm_ward"] = pw

        t_lo = df_part["raw_title"].fillna("").astype(str).str.lower()
        df_part["amenity_score"] = df_part[AMENITY_COLS].sum(axis=1)
        df_part["area_per_bedroom"] = df_part["area_m2"] / np.maximum(df_part["bedrooms"], 1.0)
        df_part["floor_ratio"] = df_part["floor"] / np.maximum(df_part["total_floors"], 1.0)
        df_part["log_area"] = np.log1p(df_part["area_m2"])
        df_part["prior_price_dist"] = np.exp(df_part["oof_ppm_dist"]) * df_part["area_m2"]
        df_part["prior_price_ward"] = np.exp(df_part["oof_ppm_ward"]) * df_part["area_m2"]
        df_part["essential_amenities"] = df_part["has_ac"] + df_part["has_water_heater"] + df_part["has_fridge"] + df_part["has_washing_machine"]
        df_part["building_amenities"] = df_part["has_elevator"] + df_part["has_fingerprint"] + df_part["free_hours"]
        furn_num = df_part["furniture_level"].map({"Không nội thất": 0, "Nội thất cơ bản": 1, "Nội thất đầy đủ": 2}).fillna(1)
        df_part["furn_num"] = furn_num
        df_part["furn_x_essential"] = furn_num * df_part["essential_amenities"]
        df_part["dist_x_furn"] = df_part["district"].astype(str) + "||" + df_part["furniture_level"].astype(str)

        df_part["total_usable_area"] = np.where(
            df_part["has_real_floors"] == 1,
            df_part["area_m2"] * np.maximum(df_part["total_floors"], 1.0),
            df_part["area_m2"] * 3.0,
        )
        df_part["is_business_front"] = t_lo.str.contains(
            r"mặt\s*phố|mặt\s*tiền|kinh\s*doanh|văn\s*phòng|\bvp\b|spa|showroom", regex=True
        ).astype(int)
        df_part["is_cap4"] = t_lo.str.contains(r"cấp\s*4", regex=True).astype(int)
        df_part["is_villa"] = t_lo.str.contains(r"biệt\s*thự|liền\s*kề|shophouse", regex=True).astype(int)

    if mode in ("g1", "room"):
        cat_cols = ["property_type", "district", "ward", "furniture_level", "dist_x_furn"]
        num_cols = (
            ["area_m2", "floor", "bedrooms", "bathrooms", "total_floors"]
            + AMENITY_COLS
            + [
                "amenity_score", "area_per_bedroom", "floor_ratio",
                "te_type_district", "te_type_dist_ward",
                "oof_ppm_dist", "oof_ppm_ward", "log_area",
                "prior_price_dist", "prior_price_ward",
                "essential_amenities", "building_amenities", "furn_num", "furn_x_essential",
            ]
        )
    elif mode == "house":
        cat_cols = ["district", "ward", "furniture_level", "alley_type", "dist_x_furn"]
        num_cols = [
            "area_m2", "total_floors", "has_real_floors", "total_usable_area",
            "bedrooms", "bathrooms", "floor",
            "is_business_front", "is_cap4", "is_villa", "log_area", "amenity_score", "area_per_bedroom",
            "te_type_district", "te_type_dist_ward", "oof_ppm_dist", "oof_ppm_ward",
            "prior_price_dist", "prior_price_ward",
        ] + AMENITY_COLS
    else:
        cat_cols = ["district", "ward", "furniture_level", "project_tier", "dist_x_furn"]
        num_cols = [
            "area_m2", "bedrooms", "bathrooms", "floor", "total_floors", "floor_ratio",
            "log_area", "amenity_score", "area_per_bedroom",
            "te_type_district", "te_type_dist_ward", "oof_ppm_dist", "oof_ppm_ward",
            "prior_price_dist", "prior_price_ward",
        ] + AMENITY_COLS

    maps = {
        "global_mean_log": global_mean_log,
        "global_mean_ppm": global_mean_ppm,
        "te_dist_map": te_dist_map,
        "te_ward_map": te_ward_map,
        "ppm_dist_map": ppm_dist_map,
        "ppm_ward_map": ppm_ward_map,
    }
    return X_tr, X_te, cat_cols, num_cols, maps


def add_ward_geo_uni(df):
    df = df.copy()
    lats, lons = [], []
    for d, w in zip(df["district"].astype(str), df["ward"].astype(str)):
        key = f"{d}||{w}"
        if key in WARD_COORDS:
            lat, lon = WARD_COORDS[key]
        else:
            lat, lon = DISTRICT_COORDS.get(d, (21.0285, 105.8542))
        lats.append(lat)
        lons.append(lon)
    lat_arr = np.array(lats, dtype=float)
    lon_arr = np.array(lons, dtype=float)
    df["dist_lat"] = lat_arr
    df["dist_lon"] = lon_arr
    df["km_to_center"] = np.sqrt(((lat_arr - 21.0285) * 111.0) ** 2 + ((lon_arr - 105.8542) * 103.6) ** 2)
    df["km_to_caugiay"] = np.sqrt(((lat_arr - 21.0362) * 111.0) ** 2 + ((lon_arr - 105.7906) * 103.6) ** 2)

    uni_dists = {}
    for uname, (ulat, ulon) in UNI_CLUSTERS.items():
        uni_dists[uname] = np.sqrt(((lat_arr - ulat) * 111.0) ** 2 + ((lon_arr - ulon) * 103.6) ** 2)
    df["km_to_nearest_uni"] = np.min(np.vstack(list(uni_dists.values())), axis=0)
    df["km_to_bk_ktqd"] = uni_dists["bk_ktqd"]
    df["km_to_dhqg_sp"] = uni_dists["dhqg_sp"]
    df["km_to_ptit_hadong"] = uni_dists["ptit_hadong"]
    return df


def eval_full(y_true, y_pred, name):
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    abs_err = np.abs(y_true - y_pred)
    rel_err = abs_err / np.maximum(y_true, 1.0)
    return {
        "Model": name,
        "N": int(len(y_true)),
        "MAE": int(round(mean_absolute_error(y_true, y_pred))),
        "MedAE": int(round(median_absolute_error(y_true, y_pred))),
        "RMSE": int(round(np.sqrt(mean_squared_error(y_true, y_pred)))),
        "MAPE%": round(float(np.mean(rel_err) * 100), 2),
        "WAPE%": round(float(np.sum(abs_err) / np.sum(y_true) * 100), 2),
        "R2": round(float(r2_score(y_true, y_pred)), 4),
        "±10%": round(float(np.mean(rel_err <= 0.10) * 100), 1),
        "±15%": round(float(np.mean(rel_err <= 0.15) * 100), 1),
        "±20%": round(float(np.mean(rel_err <= 0.20) * 100), 1),
    }
