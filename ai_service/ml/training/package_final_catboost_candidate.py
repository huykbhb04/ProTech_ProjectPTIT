"""Package final CatBoost raw-price candidates for API smoke testing.

This creates an isolated V6-compatible bundle. It never overwrites production.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import pickle
import shutil
from pathlib import Path

import numpy as np
import pandas as pd
from catboost import CatBoostRegressor

import sys
BASE = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(BASE))
from ml.features.v6_builder_v3_1 import V6FeatureBuilderV31
from ml.features.v6_contract import V6_FOUNDATION_CONTRACT

DEFAULT_DATA = BASE / "data" / "processed" / "candidates" / "v8" / "final_clean_20261206T102658Z" / "trusted_plus_v8_candidate.csv"
DEFAULT_OUT = BASE / "models" / "candidates" / "final_catboost_20261207T000000Z"
PRODUCTION = BASE / "models" / "v6_production"
SEGMENTS = {"room": "Phòng trọ", "mini_apartment_g1": "Căn hộ mini", "apartment": "Căn hộ chung cư", "house": "Nhà nguyên căn"}
CONFIGS = {
    "room": {"depth": 6, "iterations": 500, "learning_rate": 0.03, "l2_leaf_reg": 20},
    "mini_apartment_g1": {"depth": 5, "iterations": 500, "learning_rate": 0.03, "l2_leaf_reg": 18},
    "apartment": {"depth": 5, "iterations": 500, "learning_rate": 0.03, "l2_leaf_reg": 18},
    "house": {"depth": 5, "iterations": 500, "learning_rate": 0.03, "l2_leaf_reg": 18},
}


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def train_segment(frame: pd.DataFrame, profile_id: str, label: str, config: dict[str, object]):
    raw = frame[frame["property_type"].eq(label)].reset_index(drop=True).copy()
    y = pd.to_numeric(raw["price_vnd"], errors="coerce").to_numpy(float)
    groups = raw.get("duplicate_cluster_id", raw["listing_id"]).astype(str).to_numpy()
    builder = V6FeatureBuilderV31(profile_id=profile_id)
    batch = builder.fit_full(raw, y, groups)
    profile = V6_FOUNDATION_CONTRACT.profile(profile_id)
    cat_cols = list(profile.categorical_features)
    num_cols = list(profile.numerical_features) + list(profile.target_derived_features)
    x = batch.frame[cat_cols + num_cols].copy()
    for col in cat_cols:
        x[col] = x[col].fillna("unknown").astype(str)
    for col in num_cols:
        x[col] = pd.to_numeric(x[col], errors="coerce")
    model = CatBoostRegressor(
        depth=int(config["depth"]), iterations=int(config["iterations"]),
        learning_rate=float(config["learning_rate"]), l2_leaf_reg=float(config["l2_leaf_reg"]),
        loss_function="MAE", random_seed=20261207, cat_features=cat_cols,
        thread_count=4, verbose=False, allow_writing_files=False,
    )
    model.fit(x, y)
    artifact = {
        "model": model,
        "builder_state": builder.state_dict(),
        "profile_id": profile_id,
        "contract_version": V6_FOUNDATION_CONTRACT.version,
        "builder_lifecycle_version": builder.lifecycle_version,
        "feature_fingerprint": V6_FOUNDATION_CONTRACT.fingerprint(profile_id),
        "algorithm": "CatBoost",
        "config_id": f"final_raw_mae_d{config['depth']}",
        "training_configuration": {**config, "loss_function": "MAE"},
        "target_transformation": "raw_price_vnd",
        "retransformation_policy": {"mode": "identity"},
        "additional_categorical_features": [],
        "additional_numerical_features": [],
        "selection_status": "FINAL_CANDIDATE_NOT_PROMOTED",
        "research_only": True,
        "training_rows": int(len(raw)),
        "dataset_sha256": None,
    }
    return artifact, {"rows": int(len(raw)), "feature_count": int(len(cat_cols) + len(num_cols)), "config": artifact["config_id"]}


def package(data_path: Path, out_dir: Path) -> dict[str, object]:
    if out_dir.exists():
        raise FileExistsError(f"candidate bundle exists: {out_dir}")
    out_dir.mkdir(parents=True)
    frame = pd.read_csv(data_path)
    dataset_hash = sha256(data_path)
    segments = {}
    records = {}
    for profile_id, label in SEGMENTS.items():
        artifact, info = train_segment(frame, profile_id, label, CONFIGS[profile_id])
        artifact["dataset_sha256"] = dataset_hash
        filename = f"{profile_id}_final_raw_mae.pkl"
        path = out_dir / filename
        with path.open("wb") as handle:
            pickle.dump(artifact, handle, protocol=pickle.HIGHEST_PROTOCOL)
        segments[label] = {
            "profile_id": profile_id, "status": "RESEARCH_READY", "algorithm": "CatBoost",
            "config_id": artifact["config_id"], "target_transformation": "raw_price_vnd",
            "retransformation": "identity", "artifact": filename, "artifact_sha256": sha256(path),
            "metadata": f"{profile_id}_final_raw_mae.meta.json",
        }
        (out_dir / f"{profile_id}_final_raw_mae.meta.json").write_text(json.dumps({**info, "dataset_sha256": dataset_hash}, ensure_ascii=False, indent=2), encoding="utf-8")
        records[profile_id] = info
    manifest = {
        "version": "final_catboost_candidate",
        "contract_version": V6_FOUNDATION_CONTRACT.version,
        "builder_lifecycle_version": "v6_builder_v3_1",
        "source_dataset": str(data_path), "dataset_sha256": dataset_hash, "rows": int(len(frame)),
        "segments": segments, "research_only": True, "production_changed": False,
        "promotion_status": "NOT_PROMOTED_NO_TEMPORAL_HOLDOUT",
    }
    (out_dir / "v6_manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    promotion = {
        "record_version": "final_catboost_candidate_record_1", "approval_status": "NOT_PROMOTED",
        "manifest_path": "models/candidates/final_catboost_20261207T000000Z/v6_manifest.json",
        "manifest_sha256": sha256(out_dir / "v6_manifest.json"), "segments": {
            label: {"artifact": f"models/candidates/final_catboost_20261207T000000Z/{cfg['artifact']}", "artifact_sha256": cfg["artifact_sha256"]}
            for label, cfg in segments.items()
        }, "production_changed": False,
    }
    (out_dir / "V6_PROMOTION_RECORD.json").write_text(json.dumps(promotion, ensure_ascii=False, indent=2), encoding="utf-8")
    result = {"bundle": str(out_dir), "dataset_sha256": dataset_hash, "rows": int(len(frame)), "segments": records, "production_changed": False}
    (out_dir / "package_report.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()
    package(args.data, args.output)
