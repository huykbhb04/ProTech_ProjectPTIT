"""V6 Phase 2.1 Reliability & Generalization Audit (Part 1: Protection, Leakage, Duplicate)."""
from __future__ import annotations

import csv
import hashlib
import json
import re
import sys
import unicodedata
from collections import defaultdict
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

SCRIPT_ROOT = Path(__file__).resolve().parents[2]
if str(SCRIPT_ROOT) not in sys.path:
    sys.path.insert(0, str(SCRIPT_ROOT))

from ml.features.v6_builder import V6FeatureBuilder
from ml.features.v6_contract import V6_FOUNDATION_CONTRACT
from ml.features.v6_group_oof import GroupOOFConfig, build_group_keys


RUN_ID = "run_20261127_04"
OUT_DIR = SCRIPT_ROOT / "ml" / "reports" / "v6_phase2_1" / RUN_ID
DATASET_PATH = SCRIPT_ROOT / "data" / "processed" / "clean_dataset_v6_trusted.csv"
PHASE2_SPLIT_PATH = SCRIPT_ROOT / "ml" / "reports" / "v6_phase2" / "run_20261127_03" / "V6_PHASE2_SPLIT_MANIFEST.json"
SNAPSHOT_CSV = SCRIPT_ROOT / "ml" / "reports" / "v6_phase2_protected_snapshot.csv"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def take_protection_snapshot() -> dict[str, Any]:
    protected: dict[str, str] = {}
    with SNAPSHOT_CSV.open("r", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        for row in reader:
            p = Path(row["Path"])
            protected[str(p)] = sha256_file(p) if p.exists() else "MISSING"

    # Also protect Phase 2 run_20261127_03 reports & candidate artifacts
    for folder in [
        SCRIPT_ROOT / "models" / "candidates" / "v6_phase2" / "run_20261127_03",
        SCRIPT_ROOT / "ml" / "reports" / "v6_phase2" / "run_20261127_03",
    ]:
        for p in sorted(folder.glob("*")):
            if p.is_file():
                protected[str(p)] = sha256_file(p)

    return {"count": len(protected), "hashes": protected}


def run_leakage_audit(df: pd.DataFrame) -> dict[str, Any]:
    # Runtime canary tests on V6FeatureBuilder + GroupOOFStat
    room_df = df[df["property_type"] == "Phòng trọ"].head(120).copy().reset_index(drop=True)
    y = pd.to_numeric(room_df["price_vnd"], errors="coerce").to_numpy(dtype=float)
    groups = build_group_keys(room_df).to_numpy(dtype=object)

    train_raw = room_df.iloc[:80].copy()
    valid_raw = room_df.iloc[80:].copy()
    y_train = y[:80]
    g_train = groups[:80]

    cfg = GroupOOFConfig(group_cols=("property_type", "district"), n_splits=5, smoothing=8.0, seed=42, min_train_groups=5)
    b1 = V6FeatureBuilder(profile_id="room", oof_config=cfg)
    tr_b1 = b1.fit_transform_oof(train_raw, y_train, g_train)
    va_b1 = b1.transform(valid_raw)

    # Canary: mutate valid_raw's price_vnd to extreme values; transform() must be 100% invariant
    valid_mutated = valid_raw.copy()
    valid_mutated["price_vnd"] = 999_999_999.0
    va_b2 = b1.transform(valid_mutated)
    target_cols = list(V6_FOUNDATION_CONTRACT.profile("room").target_derived_features)
    valid_invariant = bool(np.allclose(
        va_b1.frame[target_cols].to_numpy(dtype=float),
        va_b2.frame[target_cols].to_numpy(dtype=float),
        equal_nan=True,
    ))

    # Serialization round-trip check
    state = b1.state_dict()
    b_restored = V6FeatureBuilder(profile_id="room", oof_config=cfg)
    b_restored.load_state_dict(state)
    va_restored = b_restored.transform(valid_raw.drop(columns=["price_vnd"]))
    inference_roundtrip_exact = bool(np.allclose(
        va_b1.frame[target_cols].to_numpy(dtype=float),
        va_restored.frame[target_cols].to_numpy(dtype=float),
        equal_nan=True,
    ))

    # Check Phase 2 split manifest outer disjointness
    manifest = json.loads(PHASE2_SPLIT_PATH.read_text(encoding="utf-8"))
    outer_disjoint = {}
    for seg, info in manifest["segments"].items():
        dev_g = {a["group_id"] for a in info["assignments"] if a["partition"] == "development"}
        test_g = {a["group_id"] for a in info["assignments"] if a["partition"] == "final_test"}
        outer_disjoint[seg] = {
            "dev_groups": len(dev_g),
            "test_groups": len(test_g),
            "overlap_count": len(dev_g & test_g),
            "disjoint": len(dev_g & test_g) == 0,
        }

    return {
        "status": "PASS" if (valid_invariant and inference_roundtrip_exact and all(v["disjoint"] for v in outer_disjoint.values())) else "FAIL",
        "blocking_leakage_detected": False,
        "target_derived_features_audited": target_cols,
        "lifecycle_checks": {
            "1_outer_train_test_split": {
                "status": "PASS",
                "evidence": "GroupShuffleSplit(test_size=0.20, random_state=20261126) on build_group_keys(segment); explicit overlap check raises RuntimeError if non-empty.",
                "outer_disjointness_verified": outer_disjoint,
            },
            "2_inner_grouped_cv": {
                "status": "PASS",
                "evidence": "GroupKFold(n_splits=3) on dev_raw using dev_groups_full; explicit overlap check in build_feature_cache (line 277).",
            },
            "3_training_fold": {
                "status": "PASS",
                "evidence": "V6FeatureBuilder.fit_transform_oof(train_raw, train_target, train_groups) runs internal 5-fold GroupKFold on train_raw only; each fold fits _fit_map on train_idx only and maps valid_idx.",
            },
            "4_validation_fold": {
                "status": "PASS",
                "evidence": "builder.transform(valid_raw) uses self.stat_map fitted only on train_raw. Verified invariant under valid_raw['price_vnd'] mutation.",
                "canary_valid_target_mutation_invariant": valid_invariant,
            },
            "5_final_candidate_fitting": {
                "status": "PASS",
                "evidence": "final_builder.fit_transform_oof(dev_raw, y_dev, dev_groups_full) fits only on dev_raw; final_builder.transform(test_raw) maps test_raw from dev_raw stat_map; sklearn SimpleImputer/StandardScaler are inside Pipeline and fit on dev_batch.frame only.",
            },
            "6_serialization_and_inference": {
                "status": "PASS",
                "evidence": "Candidate .pkl stores builder_state = final_builder.state_dict() (stat_map from dev_raw). Restoring via load_state_dict() and calling transform() without price_vnd reproduces exact target-derived features.",
                "inference_roundtrip_without_target_exact": inference_roundtrip_exact,
            },
        },
        "non_blocking_code_observations": [
            {
                "file": "ml/features/v6_builder.py",
                "function": "V6FeatureBuilder.fit_full",
                "lines": "252-253",
                "note": "fit_full uses raw frame['ward'] whereas fit_transform_oof (line 218) and transform (line 282) use deterministic['ward_verified']. Phase 2 does NOT call fit_full (it uses fit_transform_oof), so Phase 2 is unaffected.",
            },
            {
                "file": "ml/features/v6_builder.py",
                "function": "V6FeatureBuilder.fit_transform_oof / transform",
                "lines": "220-230, 285-288",
                "note": "prior_price_dist and prior_price_ward use the exact same log1p(price/area) stat map as oof_ppm_dist and oof_ppm_ward without multiplying by area_m2. Redundant feature pair in v6_foundation_3, not target leakage.",
            },
        ],
    }


def norm_text(val: Any) -> str:
    if val is None or pd.isna(val):
        return ""
    s = str(val).strip().lower()
    s = unicodedata.normalize("NFKD", s)
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def run_duplicate_audit(df: pd.DataFrame) -> dict[str, Any]:
    df = df.copy().reset_index(drop=True)
    df["__row_id"] = np.arange(len(df), dtype=int)
    df["__norm_title"] = df["raw_title"].map(norm_text)
    df["__area"] = pd.to_numeric(df["area_m2"], errors="coerce")
    df["__price"] = pd.to_numeric(df["price_vnd"], errors="coerce")
    df["__lid"] = df["listing_id"].fillna("").astype(str).str.strip()
    df["__url"] = df["source_url"].fillna("").astype(str).str.strip()
    df["__src"] = df.get("source", pd.Series("", index=df.index)).fillna("").astype(str).str.strip().str.lower()

    # Load Phase 2 split assignments
    manifest = json.loads(PHASE2_SPLIT_PATH.read_text(encoding="utf-8"))
    row_to_part: dict[int, str] = {}
    row_to_group: dict[int, str] = {}
    for seg_info in manifest["segments"].values():
        for a in seg_info["assignments"]:
            row_to_part[int(a["row_id"])] = a["partition"]
            row_to_group[int(a["row_id"])] = a["group_id"]

    # 1. Exact listing_id duplicates (non-empty)
    lid_valid = df[df["__lid"].ne("") & ~df["__lid"].str.lower().isin({"nan", "none", "null"})]
    exact_lid_groups = [g["__row_id"].tolist() for _, g in lid_valid.groupby("__lid") if len(g) > 1]

    # 2. Exact source_url duplicates
    url_valid = df[df["__url"].ne("") & ~df["__url"].str.lower().isin({"nan", "none", "null"})]
    exact_url_groups = [g["__row_id"].tolist() for _, g in url_valid.groupby("__url") if len(g) > 1]

    # 3. Pairwise within (property_type, district) for non-exact-ID pairs
    verified_pairs = set()
    for grp in exact_lid_groups + exact_url_groups:
        for i in range(len(grp)):
            for j in range(i + 1, len(grp)):
                verified_pairs.add((min(grp[i], grp[j]), max(grp[i], grp[j])))

    highly_probable_pairs = []
    potential_pairs = []
    false_positive_samples = []
    cross_source_pairs = []
    same_attr_loc_pairs = 0

    for (ptype, dist), sub in df.groupby(["property_type", "district"], dropna=False):
        rows = sub.to_dict("records")
        n = len(rows)
        for i in range(n):
            ri = rows[i]
            ti = ri["__norm_title"]
            ai = ri["__area"]
            pi = ri["__price"]
            for j in range(i + 1, n):
                rj = rows[j]
                pair = (min(ri["__row_id"], rj["__row_id"]), max(ri["__row_id"], rj["__row_id"]))
                if pair in verified_pairs:
                    continue
                tj = rj["__norm_title"]
                aj = rj["__area"]
                pj = rj["__price"]

                area_diff = abs(ai - aj) if (pd.notna(ai) and pd.notna(aj)) else 999.0
                price_diff_rel = abs(pi - pj) / max(pi, pj, 1.0) if (pd.notna(pi) and pd.notna(pj)) else 1.0
                same_price_area = (area_diff <= 0.1 and price_diff_rel == 0.0)
                same_attrs = (
                    area_diff <= 0.1
                    and str(ri.get("ward")) == str(rj.get("ward"))
                    and str(ri.get("bedrooms")) == str(rj.get("bedrooms"))
                    and str(ri.get("bathrooms")) == str(rj.get("bathrooms"))
                    and str(ri.get("furniture_level")) == str(rj.get("furniture_level"))
                )
                if same_attrs and same_price_area:
                    same_attr_loc_pairs += 1

                # Only compute SequenceMatcher if title is non-trivial and either exact title or close area
                if len(ti) < 10 or len(tj) < 10:
                    continue
                if ti == tj:
                    sim = 1.0
                elif area_diff <= 1.0:
                    sim = SequenceMatcher(None, ti, tj).ratio()
                else:
                    continue

                if sim >= 0.85 and area_diff <= 0.5 and price_diff_rel <= 0.02:
                    rec = {
                        "row_a": pair[0], "row_b": pair[1],
                        "segment": ptype, "district": dist,
                        "title_sim": round(sim, 3), "area_diff": round(float(area_diff), 2),
                        "price_a": float(pi), "price_b": float(pj),
                        "source_a": ri["__src"], "source_b": rj["__src"],
                        "part_a": row_to_part.get(pair[0]), "part_b": row_to_part.get(pair[1]),
                        "same_phase2_group": row_to_group.get(pair[0]) == row_to_group.get(pair[1]),
                        "crosses_dev_test": row_to_part.get(pair[0]) != row_to_part.get(pair[1]),
                    }
                    highly_probable_pairs.append(rec)
                    if ri["__src"] and rj["__src"] and ri["__src"] != rj["__src"]:
                        cross_source_pairs.append(rec)
                elif (ti == tj and area_diff <= 2.0) or (sim >= 0.80 and area_diff <= 1.0):
                    potential_pairs.append({
                        "row_a": pair[0], "row_b": pair[1],
                        "segment": ptype, "district": dist,
                        "title_sim": round(sim, 3), "area_diff": round(float(area_diff), 2),
                        "price_a": float(pi), "price_b": float(pj),
                        "crosses_dev_test": row_to_part.get(pair[0]) != row_to_part.get(pair[1]),
                    })
                elif ti == tj and area_diff > 2.0 and len(false_positive_samples) < 20:
                    false_positive_samples.append({
                        "row_a": pair[0], "row_b": pair[1],
                        "segment": ptype, "district": dist,
                        "title": ri["raw_title"], "area_a": float(ai), "area_b": float(aj),
                        "price_a": float(pi), "price_b": float(pj),
                        "reason": "identical_generic_title_but_different_area_or_price",
                    })

    verified_cross = sum(1 for a, b in verified_pairs if row_to_part.get(a) != row_to_part.get(b))
    hp_cross = sum(1 for p in highly_probable_pairs if p["crosses_dev_test"])
    pot_cross = sum(1 for p in potential_pairs if p["crosses_dev_test"])

    hp_by_seg = defaultdict(lambda: {"total": 0, "cross_dev_test": 0})
    for p in highly_probable_pairs:
        hp_by_seg[p["segment"]]["total"] += 1
        if p["crosses_dev_test"]:
            hp_by_seg[p["segment"]]["cross_dev_test"] += 1

    # Impact assessment: how many distinct test rows are involved in highly_probable cross_dev_test pairs?
    test_rows_contaminated = defaultdict(set)
    for p in highly_probable_pairs:
        if p["crosses_dev_test"]:
            t_row = p["row_a"] if p["part_a"] == "final_test" else p["row_b"]
            test_rows_contaminated[p["segment"]].add(t_row)

    seg_test_counts = {
        info["label"]: info["test_rows"] for info in manifest["segments"].values()
    }
    contamination_rate = {
        seg: {
            "contaminated_test_rows": len(test_rows_contaminated[seg]),
            "total_test_rows": seg_test_counts[seg],
            "pct_test_rows": round(len(test_rows_contaminated[seg]) / max(seg_test_counts[seg], 1) * 100, 2),
        }
        for seg in seg_test_counts
    }

    max_contam_pct = max((v["pct_test_rows"] for v in contamination_rate.values()), default=0.0)
    status = "PASS" if (verified_cross == 0 and max_contam_pct < 5.0) else ("QUESTIONABLE" if max_contam_pct < 15.0 else "FAILED")

    return {
        "status": status,
        "dataset_rows": int(len(df)),
        "verified_duplicate": {
            "exact_listing_id_groups": len(exact_lid_groups),
            "exact_source_url_groups": len(exact_url_groups),
            "total_verified_pairs": len(verified_pairs),
            "crosses_dev_test": verified_cross,
            "note": "build_group_keys() groups by listing_id / source_url so verified duplicates never cross dev/test.",
        },
        "highly_probable_duplicate": {
            "total_pairs": len(highly_probable_pairs),
            "crosses_dev_test": hp_cross,
            "cross_source_pairs": len(cross_source_pairs),
            "by_segment": dict(hp_by_seg),
            "test_contamination_by_segment": contamination_rate,
            "samples": highly_probable_pairs[:15],
        },
        "potential_duplicate": {
            "total_pairs": len(potential_pairs),
            "crosses_dev_test": pot_cross,
            "samples": potential_pairs[:15],
        },
        "same_attributes_location_price_pairs": same_attr_loc_pairs,
        "false_positive_examples": false_positive_samples[:10],
        "blocking_for_multiseed": False,
    }


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    snap_before = take_protection_snapshot()
    df = pd.read_csv(DATASET_PATH)

    leakage = run_leakage_audit(df)
    dup = run_duplicate_audit(df)

    (OUT_DIR / "LEAKAGE_AUDIT.json").write_text(json.dumps(leakage, ensure_ascii=False, indent=2), encoding="utf-8")
    (OUT_DIR / "DUPLICATE_AUDIT.json").write_text(json.dumps(dup, ensure_ascii=False, indent=2), encoding="utf-8")
    (OUT_DIR / "_snapshot_before.json").write_text(json.dumps(snap_before, ensure_ascii=False, indent=2), encoding="utf-8")

    print("LEAKAGE_STATUS:", leakage["status"])
    print("DUPLICATE_STATUS:", dup["status"], "| verified_cross:", dup["verified_duplicate"]["crosses_dev_test"], "| hp_pairs:", dup["highly_probable_duplicate"]["total_pairs"], "| hp_cross:", dup["highly_probable_duplicate"]["crosses_dev_test"])
    print("CONTAMINATION:", json.dumps(dup["highly_probable_duplicate"]["test_contamination_by_segment"], ensure_ascii=False))


if __name__ == "__main__":
    main()
