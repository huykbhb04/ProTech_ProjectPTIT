"""TASK 02.2 — Segment-Specific Feature Cleanup & Compatibility Validation.

Non-destructive research proposal:
- Does NOT modify v6_foundation_3 (ml/features/v6_contract.py), trusted dataset,
  production models, API, or V6 production manifest.
- Removes `bedrooms`, `bathrooms`, and dependent `area_per_bedroom` ONLY from
  `room` and `mini_apartment_g1` in a separate versioned contract
  (`v6_foundation_4_cleanup_proposal`), while preserving `apartment` and `house`
  100% unchanged and keeping `has_private_bathroom` across all segments.
"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from catboost import CatBoostRegressor
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

ROOT = Path(__file__).resolve().parents[3]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from ml.features.v6_builder_v3_1 import V6FeatureBuilderV31
from ml.features.v6_contract import (
    FeatureProfile,
    V6FeatureContract,
    V6_FOUNDATION_CONTRACT,
    _specs,
)
from ml.features.v6_group_oof import GroupOOFConfig, build_group_keys

DATA = ROOT / "data/processed/clean_dataset_v6_trusted.csv"
MANIFEST = ROOT / "ml/reports/v6_phase2/run_20261127_03/V6_PHASE2_SPLIT_MANIFEST.json"
OUT = ROOT / "ml/research/task02"
EXPECTED_DATA_HASH = "dab50488d8ecee71278c2bc045b833a7b07e06f8dbb7463bf0dc54b1a9146903"

DROP_BY_SEGMENT = {
    "room": ("bedrooms", "bathrooms", "area_per_bedroom"),
    "mini_apartment_g1": ("bedrooms", "bathrooms", "area_per_bedroom"),
    "apartment": (),
    "house": (),
}


def build_cleanup_contract() -> V6FeatureContract:
    profiles: dict[str, FeatureProfile] = {}
    for pid, base in V6_FOUNDATION_CONTRACT.profiles.items():
        drops = set(DROP_BY_SEGMENT.get(pid, ()))
        cat = tuple(c for c in base.categorical_features if c not in drops)
        num = tuple(c for c in base.numerical_features if c not in drops)
        der = tuple(c for c in base.derived_features if c not in drops)
        tder = tuple(c for c in base.target_derived_features if c not in drops)
        ordered = tuple(c for c in base.ordered_features if c not in drops)
        profiles[pid] = FeatureProfile(
            profile_id=pid,
            ordered_features=ordered,
            categorical_features=cat,
            numerical_features=num,
            feature_specs=_specs(ordered, cat),
            derived_features=der,
            target_derived_features=tder,
            provenance_fields=tuple(f"{name}_source" for name in ordered),
        )
    return V6FeatureContract(
        version="v6_foundation_4_cleanup_proposal",
        profiles=profiles,
    )


def prep_catboost(x: pd.DataFrame, cat: tuple[str, ...], num: tuple[str, ...]) -> pd.DataFrame:
    out = x[list(cat) + list(num)].copy()
    for c in cat:
        out[c] = out[c].fillna("unknown").astype(str)
    for c in num:
        out[c] = pd.to_numeric(out[c], errors="coerce")
    return out


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    actual_hash = hashlib.sha256(DATA.read_bytes()).hexdigest()
    assert actual_hash == EXPECTED_DATA_HASH, f"Dataset hash changed: {actual_hash}"

    contract_new = build_cleanup_contract()
    df_all = pd.read_csv(DATA, low_memory=False)
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    oof_cfg = GroupOOFConfig(
        group_cols=("property_type", "district"),
        n_splits=5,
        smoothing=8.0,
        seed=42,
        min_train_groups=5,
    )

    report: dict[str, object] = {
        "dataset_sha256": actual_hash,
        "dataset_unchanged": True,
        "base_contract_version": V6_FOUNDATION_CONTRACT.version,
        "proposal_contract_version": contract_new.version,
        "final_holdout_used": False,
        "segments": {},
    }

    for seg in ("room", "mini_apartment_g1", "apartment", "house"):
        old_p = V6_FOUNDATION_CONTRACT.profile(seg)
        new_p = contract_new.profile(seg)
        dropped = [f for f in old_p.ordered_features if f not in new_p.ordered_features]

        # Check order preservation of remaining features
        expected_remaining = [f for f in old_p.ordered_features if f not in set(DROP_BY_SEGMENT[seg])]
        assert list(new_p.ordered_features) == expected_remaining, f"Order changed in {seg}"

        assigns = manifest["segments"][seg]["assignments"]
        dev_ids = [x["row_id"] for x in assigns if x["partition"] == "development"]
        d_dev = df_all.loc[dev_ids].copy().reset_index(drop=True)
        y_dev = d_dev["price_vnd"].to_numpy(float)
        groups_dev = build_group_keys(d_dev).to_numpy(object)

        # 1. Train/Infer lifecycle compatibility: fit_transform_oof -> transform AND fit_full -> transform
        tr_slice = d_dev.iloc[:-20].copy()
        va_slice = d_dev.iloc[-20:].copy()
        y_tr = y_dev[:-20]
        g_tr = groups_dev[:-20]

        builder_oof = V6FeatureBuilderV31(contract=contract_new, profile_id=seg, oof_config=oof_cfg)
        b_tr = builder_oof.fit_transform_oof(tr_slice, y_tr, g_tr)
        b_va = builder_oof.transform(va_slice)
        assert b_tr.feature_names == new_p.ordered_features
        assert b_va.feature_names == new_p.ordered_features
        assert list(b_tr.frame.columns) == list(b_va.frame.columns)

        builder_full = V6FeatureBuilderV31(contract=contract_new, profile_id=seg, oof_config=oof_cfg)
        b_full = builder_full.fit_full(d_dev, y_dev, groups_dev)
        b_single = builder_full.transform(d_dev.iloc[:3].copy())
        assert list(b_full.frame.columns) == list(b_single.frame.columns)

        # 2. Model smoke test (CatBoost for all; + Ridge for Apartment)
        tx = prep_catboost(b_tr.frame, new_p.categorical_features, new_p.numerical_features + new_p.target_derived_features)
        vx = prep_catboost(b_va.frame, new_p.categorical_features, new_p.numerical_features + new_p.target_derived_features)
        cb = CatBoostRegressor(
            depth=4, iterations=30, learning_rate=0.05, random_seed=42,
            verbose=False, allow_writing_files=False, thread_count=-1,
        )
        cb.fit(tx, np.log1p(y_tr), cat_features=list(new_p.categorical_features))
        pred_cb = np.expm1(cb.predict(vx))
        assert np.all(np.isfinite(pred_cb)) and len(pred_cb) == 20

        ridge_ok = None
        if seg == "apartment":
            cat_c = list(new_p.categorical_features)
            num_c = list(new_p.numerical_features + new_p.target_derived_features)
            pre = ColumnTransformer([
                ("cat", Pipeline([("imp", SimpleImputer(strategy="constant", fill_value="unknown")), ("ohe", OneHotEncoder(handle_unknown="ignore"))]), cat_c),
                ("num", Pipeline([("imp", SimpleImputer(strategy="median")), ("sc", StandardScaler())]), num_c),
            ])
            ridge = Pipeline([("pre", pre), ("reg", Ridge(alpha=10.0))])
            ridge.fit(b_tr.frame[cat_c + num_c], np.log1p(y_tr))
            pred_r = np.expm1(ridge.predict(b_va.frame[cat_c + num_c]))
            assert np.all(np.isfinite(pred_r)) and len(pred_r) == 20
            ridge_ok = True

        report["segments"][seg] = {
            "before_count": len(old_p.ordered_features),
            "after_count": len(new_p.ordered_features),
            "dropped_features": dropped,
            "has_private_bathroom_kept": "has_private_bathroom" in new_p.ordered_features,
            "bedrooms_present": "bedrooms" in new_p.ordered_features,
            "bathrooms_present": "bathrooms" in new_p.ordered_features,
            "area_per_bedroom_present": "area_per_bedroom" in new_p.ordered_features,
            "old_fingerprint": V6_FOUNDATION_CONTRACT.fingerprint(seg),
            "new_fingerprint": contract_new.fingerprint(seg),
            "order_preserved": True,
            "train_infer_schema_match": True,
            "catboost_smoke_pass": True,
            "ridge_smoke_pass": ridge_ok,
            "sample_pred_mean_vnd": round(float(pred_cb.mean()), 2),
        }

    (OUT / "task02_2_cleanup_validation.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print("TASK02_2_SMOKE_PASS", json.dumps({k: (v["before_count"], v["after_count"], v["dropped_features"]) for k, v in report["segments"].items()}))


if __name__ == "__main__":
    main()
