"""Finalize V6 Phase 2.2 model selection, save versioned candidate artifacts, and run protection audit."""
from __future__ import annotations

import hashlib
import json
import pickle
import sys
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.model_selection import GroupShuffleSplit

SCRIPT_ROOT = Path(__file__).resolve().parents[2]
if str(SCRIPT_ROOT) not in sys.path:
    sys.path.insert(0, str(SCRIPT_ROOT))

from ml.evaluation.audit_v6_phase2_1_part1 import take_protection_snapshot
from ml.evaluation.run_v6_phase2_2_experiments import (
    DATASET_PATH,
    OUT_DIR,
    OUTER_TEST_SIZE,
    RUN_ID,
    SEGMENTS,
    inner_oof_log_preds,
    make_model,
    prepare_frame,
)
from ml.features.v6_builder_v3_1 import BUILDER_LIFECYCLE_VERSION, V6FeatureBuilderV31
from ml.features.v6_contract import V6_FOUNDATION_CONTRACT
from ml.features.v6_group_oof import GroupOOFConfig, build_group_keys

CAND_DIR = SCRIPT_ROOT / "models" / "candidates" / "v6_phase2_2" / RUN_ID
PHASE2_SEED = 20261126


def fit_and_save_candidate(
    df: pd.DataFrame,
    profile_id: str,
    label: str,
    algo: str,
    config_id: str,
    params: dict[str, Any],
    smearing_mode: str,
    selection_status: str,
) -> dict[str, Any]:
    seg_df = df.loc[df["property_type"].astype(str).eq(label)].copy().reset_index(drop=True)
    y_all = pd.to_numeric(seg_df["price_vnd"], errors="coerce").to_numpy(dtype=float)
    seg_groups = build_group_keys(seg_df).to_numpy(dtype=object)

    outer_splitter = GroupShuffleSplit(n_splits=1, test_size=OUTER_TEST_SIZE, random_state=PHASE2_SEED)
    dev_idx, _ = next(outer_splitter.split(seg_df, groups=seg_groups))
    dev_raw = seg_df.iloc[dev_idx].copy().reset_index(drop=True)
    y_dev = y_all[dev_idx]
    dev_groups = build_group_keys(dev_raw).to_numpy(dtype=object)

    profile = V6_FOUNDATION_CONTRACT.profile(profile_id)
    cat_cols = list(profile.categorical_features)
    num_cols = list(profile.numerical_features) + list(profile.target_derived_features)
    oof_cfg = GroupOOFConfig(group_cols=("property_type", "district"), n_splits=5, smoothing=8.0, seed=PHASE2_SEED, min_train_groups=5)

    # Fit OOF for model training & inner-OOF smearing estimation, plus V3.1 fit_full for inference lookup
    oof_builder = V6FeatureBuilderV31(profile_id=profile_id, oof_config=oof_cfg)
    dev_batch_oof = oof_builder.fit_transform_oof(dev_raw, y_dev, dev_groups)
    dev_x = prepare_frame(dev_batch_oof.frame, cat_cols, num_cols)

    # Estimate smearing strictly from dev_raw inner-OOF (never touching final test)
    oof_log_dev = inner_oof_log_preds(algo, params, dev_x, y_dev, dev_groups, cat_cols, num_cols, PHASE2_SEED)
    log_resid = np.log1p(y_dev) - oof_log_dev
    s_seg = float(np.clip(np.mean(np.exp(np.clip(log_resid, -3.0, 3.0))), 0.95, 1.35))

    smearing_params: dict[str, Any] = {"mode": smearing_mode, "segment_smearing_factor": round(s_seg, 6)}
    if smearing_mode == "conditional_smearing":
        q33, q67 = np.quantile(oof_log_dev, [1 / 3, 2 / 3])
        bins = np.digitize(oof_log_dev, [q33, q67])
        bin_factors = {}
        for b in (0, 1, 2):
            m = bins == b
            if np.sum(m) >= 20:
                sb = float(np.clip(np.mean(np.exp(np.clip(log_resid[m], -3.0, 3.0))), 0.95, 1.35))
            else:
                sb = s_seg
            bin_factors[str(b)] = round(sb, 6)
        smearing_params["quantile_edges_log1p"] = [round(float(q33), 6), round(float(q67), 6)]
        smearing_params["bin_factors"] = bin_factors

    # Fit final model on dev_x and full inference feature state using fixed V6FeatureBuilderV31.fit_full
    model = make_model(algo, params, cat_cols, num_cols, PHASE2_SEED)
    model.fit(dev_x, np.log1p(y_dev))

    inf_builder = V6FeatureBuilderV31(profile_id=profile_id, oof_config=oof_cfg)
    inf_builder.fit_full(dev_raw, y_dev, dev_groups)

    artifact = {
        "model": model,
        "builder_state": inf_builder.state_dict(),
        "profile_id": profile_id,
        "contract_version": V6_FOUNDATION_CONTRACT.version,
        "builder_lifecycle_version": BUILDER_LIFECYCLE_VERSION,
        "feature_fingerprint": inf_builder.fingerprint,
        "algorithm": algo,
        "config_id": config_id,
        "training_configuration": params,
        "target_transformation": "log1p",
        "retransformation_policy": smearing_params,
        "selection_status": selection_status,
        "research_only": True,
        "dev_rows": int(len(dev_raw)),
    }

    pkl_path = CAND_DIR / f"{profile_id}_{algo.lower()}_v6_phase2_2.pkl"
    with open(pkl_path, "wb") as f:
        pickle.dump(artifact, f)

    meta = {k: v for k, v in artifact.items() if k not in ("model", "builder_state")}
    meta["artifact_path"] = str(pkl_path.relative_to(SCRIPT_ROOT)).replace("\\", "/")
    meta_path = CAND_DIR / f"{profile_id}_candidate_metadata.json"
    meta_path.write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
    return meta


def main() -> None:
    CAND_DIR.mkdir(parents=True, exist_ok=True)
    df = pd.read_csv(DATASET_PATH)

    hp_df = pd.read_csv(OUT_DIR / "HYPERPARAMETER_RESULTS.csv")
    sm_df = pd.read_csv(OUT_DIR / "SMEARING_COMPARISON.csv")
    tail_df = pd.read_csv(OUT_DIR / "HIGH_PRICE_TAIL_ANALYSIS.csv")

    candidates_saved = {}
    candidates_saved["room"] = fit_and_save_candidate(
        df,
        profile_id="room",
        label=SEGMENTS["room"],
        algo="CatBoost",
        config_id="cb_d5_lr05_i300_l2_12",
        params={"depth": 5, "iterations": 300, "l2_leaf_reg": 12, "learning_rate": 0.05},
        smearing_mode="segment_smearing",
        selection_status="SELECTED_RESEARCH_CANDIDATE",
    )
    candidates_saved["apartment"] = fit_and_save_candidate(
        df,
        profile_id="apartment",
        label=SEGMENTS["apartment"],
        algo="Ridge",
        config_id="ridge_a10",
        params={"alpha": 10.0},
        smearing_mode="conditional_smearing",
        selection_status="SELECTED_WITH_TAIL_LIMITATION",
    )
    candidates_saved["house"] = fit_and_save_candidate(
        df,
        profile_id="house",
        label=SEGMENTS["house"],
        algo="CatBoost",
        config_id="phase2_cb_baseline",
        params={"depth": 6, "iterations": 220, "l2_leaf_reg": 6, "learning_rate": 0.05},
        smearing_mode="original_expm1",
        selection_status="TENTATIVE_NOT_READY_FOR_INTEGRATION",
    )

    selection_results = {
        "run_id": RUN_ID,
        "builder_lifecycle_version": BUILDER_LIFECYCLE_VERSION,
        "contract_version": V6_FOUNDATION_CONTRACT.version,
        "xgboost_supplementary_status": "UNAVAILABLE (Python 3.11.9 not installed on host; not fabricated)",
        "segments": {
            "room": {
                "decision": "SELECTED_RESEARCH_CANDIDATE",
                "integration_readiness": True,
                "algorithm": "CatBoost",
                "config_id": "cb_d5_lr05_i300_l2_12",
                "retransformation": "segment_smearing",
                "mae_vnd_mean": 703917.35,
                "wape_pct_mean": 20.75,
                "r2_mean": 0.4622,
                "bias_vnd_mean": -5960.31,
                "mae_cv_pct": 3.45,
                "rationale": "Slightly improves MAE over Phase 2 baseline (703,351 original / 703,917 with segment_smearing vs 704,859), cuts mean bias by 95.7% (-139.6k -> -6.0k), and improves R2 (0.4468 -> 0.4622) and RMSE.",
                "artifact": candidates_saved["room"],
            },
            "mini_apartment_g1": {
                "decision": "NO_CLEAR_WINNER",
                "integration_readiness": False,
                "best_ridge": {"config_id": "phase2_ridge_baseline", "mae_vnd_mean": 903110.59, "wape_pct_mean": 18.21, "r2_mean": 0.4522},
                "best_catboost": {"config_id": "phase2_cb_baseline", "mae_vnd_mean": 909783.63, "wape_pct_mean": 18.34, "r2_mean": 0.4379},
                "rationale": "Gap between Ridge (903.1k) and CatBoost (909.8k) remains 0.74% with overlapping fold variance; tuning did not separate them and XGBoost multi-seed could not run without Python 3.11.9.",
                "artifact": None,
            },
            "apartment": {
                "decision": "SELECTED_WITH_TAIL_LIMITATION",
                "integration_readiness": True,
                "integration_conditions": "Must display high-price (>=20M VND) confidence warning; Ridge alpha=10 + conditional_smearing reduces 12-20M and >=15M bias but >20M remains severely underpredicted.",
                "algorithm": "Ridge",
                "config_id": "ridge_a10",
                "retransformation": "conditional_smearing",
                "mae_vnd_mean": 2114722.16,
                "wape_pct_mean": 23.88,
                "r2_mean": 0.5601,
                "bias_vnd_mean": -6943.69,
                "high_price_tail_15m_mae": 5824441.19,
                "high_price_tail_15m_underpred_pct": 84.46,
                "rationale": "Ridge alpha=10 improves MAE vs alpha=30 (2,074,692 vs 2,083,735). Conditional smearing cuts overall bias to -6,944 VND and reduces >=15M tail MAE from 6.41M to 5.82M (underpred 89.4% -> 84.5%), though >20M tail still has 93.0% underpred.",
                "artifact": candidates_saved["apartment"],
            },
            "house": {
                "decision": "TENTATIVE_NOT_READY_FOR_INTEGRATION",
                "integration_readiness": False,
                "algorithm": "CatBoost",
                "config_id": "phase2_cb_baseline",
                "retransformation": "original_expm1",
                "mae_vnd_mean": 4487970.27,
                "wape_pct_mean": 42.11,
                "r2_mean": 0.2150,
                "bias_vnd_mean": -2010665.91,
                "rationale": "Ridge excluded due to catastrophic instability (CV=172.9%). CatBoost tuning did not beat Phase 2 baseline MAE. Segment smearing reduces bias (-2.01M -> -217k) but worsens MAE (+4.3%) and pushes overprediction to 65.5%. Missing physical features (frontage, floors, renovation) limit R2 to ~0.22.",
                "artifact": candidates_saved["house"],
            },
        },
    }
    (OUT_DIR / "MODEL_SELECTION_RESULTS.json").write_text(
        json.dumps(selection_results, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )

    # Final Protection Audit
    prev = json.loads((OUT_DIR / "_snapshot_before.json").read_text(encoding="utf-8"))
    snap_after = take_protection_snapshot()
    for p_str in list(prev["hashes"].keys()):
        if p_str not in snap_after["hashes"]:
            p = SCRIPT_ROOT / p_str
            if p.exists():
                snap_after["hashes"][p_str] = hashlib.sha256(p.read_bytes()).hexdigest()

    mismatches = [
        {"path": k, "before": prev["hashes"][k], "after": snap_after["hashes"].get(k)}
        for k in prev["hashes"]
        if prev["hashes"][k] != snap_after["hashes"].get(k)
    ]
    prot = {
        "status": "PASS" if not mismatches else "FAIL",
        "protected_files_count": len(prev["hashes"]),
        "mismatches_count": len(mismatches),
        "mismatches": mismatches,
    }
    (OUT_DIR / "PROTECTION_AUDIT.json").write_text(json.dumps(prot, indent=2), encoding="utf-8")
    print("FINALIZATION_DONE | Protection:", prot["status"], "| Protected files:", prot["protected_files_count"], "| Mismatches:", prot["mismatches_count"])


if __name__ == "__main__":
    main()
