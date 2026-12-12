"""Read-only Phase 3 preflight verification.

Captures authoritative contract/split/fold metadata and protected hashes without
training models or modifying production assets.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Any

import pandas as pd

ROOT = Path(__file__).resolve().parents[3]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from ml.features.v6_contract import V6_FOUNDATION_CONTRACT
from ml.features.v6_group_oof import build_group_keys, group_identity_metadata

DATASET = ROOT / "data/processed/clean_dataset_v6_trusted.csv"
MANIFEST = ROOT / "ml/reports/v6_phase2/run_20261127_03/V6_PHASE2_SPLIT_MANIFEST.json"
OUT = ROOT / "ml/research/phase3"
PROFILES = {
    "room": "Phòng trọ",
    "mini_apartment_g1": "Căn hộ mini",
    "apartment": "Căn hộ chung cư",
    "house": "Nhà nguyên căn",
}
EXPECTED_DATASET_SHA256 = "dab50488d8ecee71278c2bc045b833a7b07e06f8dbb7463bf0dc54b1a9146903"


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def protected_paths() -> list[Path]:
    paths = [
        ROOT / "api/price_api.py",
        ROOT / "ml/inference/v6_runtime.py",
        ROOT / "ml/features/v6_contract.py",
        ROOT / "ml/features/v6_builder.py",
        ROOT / "ml/features/v6_builder_v3_1.py",
        ROOT / "ml/features/v6_group_oof.py",
        ROOT / "models/metadata/registry.json",
        ROOT / "models/v6_production/v6_manifest.json",
        ROOT / "models/v6_production/V6_PROMOTION_RECORD.json",
        ROOT / "data/processed/clean_dataset_v6_trusted.csv",
    ]
    for directory in (ROOT / "data/quarantine", ROOT / "data/raw", ROOT / "models/production", ROOT / "models/fallback"):
        if directory.exists():
            paths.extend(p for p in directory.rglob("*") if p.is_file())
    paths.extend([
        ROOT / "models/v6_production/room_v6.pkl",
        ROOT / "models/v6_production/apartment_v6_v6_final.pkl",
    ])
    return sorted(set(paths))


def snapshot(path: Path) -> dict[str, Any]:
    rows = []
    for item in protected_paths():
        rows.append({"path": str(item.relative_to(ROOT)).replace("\\", "/"), "exists": item.exists(), "sha256": sha256(item) if item.exists() else None})
    path.write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")
    return {row["path"]: row for row in rows}


def compare_snapshot(before_path: Path, after_path: Path) -> dict[str, Any]:
    before = {x["path"]: x for x in json.loads(before_path.read_text(encoding="utf-8"))}
    after = {x["path"]: x for x in json.loads(after_path.read_text(encoding="utf-8"))}
    changed = []
    missing = []
    for path, row in before.items():
        if not after.get(path, {}).get("exists"):
            missing.append(path)
        elif after[path]["sha256"] != row["sha256"]:
            changed.append(path)
    return {"before_count": len(before), "after_count": len(after), "changed": changed, "missing": missing, "pass": not changed and not missing}


def build_preflight() -> dict[str, Any]:
    if sha256(DATASET) != EXPECTED_DATASET_SHA256:
        raise RuntimeError("trusted dataset hash mismatch")
    data = pd.read_csv(DATASET, low_memory=False)
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    if manifest.get("seed") != 20261126 or manifest.get("test_size") != 0.2:
        raise RuntimeError("unexpected approved split configuration")
    profiles = {}
    splits = {}
    for profile_id, label in PROFILES.items():
        profile = V6_FOUNDATION_CONTRACT.profile(profile_id)
        seg = data.loc[data["property_type"].astype(str).eq(label)].copy().reset_index(drop=True)
        cfg = manifest["segments"][profile_id]
        assignments = cfg["assignments"]
        development = [x for x in assignments if x["partition"] == "development"]
        final_test = [x for x in assignments if x["partition"] == "final_test"]
        dev_ids = [x["row_id"] for x in development]
        test_ids = [x["row_id"] for x in final_test]
        groups = build_group_keys(data.loc[dev_ids]).astype(str)
        test_groups = build_group_keys(data.loc[test_ids]).astype(str)
        overlap = sorted(set(groups.tolist()) & set(test_groups.tolist()))
        profiles[profile_id] = {
            "label": label,
            "rows": len(seg),
            "ordered_features": list(profile.ordered_features),
            "categorical_features": list(profile.categorical_features),
            "numerical_features": list(profile.numerical_features),
            "target_derived_features": list(profile.target_derived_features),
            "fingerprint": V6_FOUNDATION_CONTRACT.fingerprint(profile_id),
        }
        splits[profile_id] = {
            "development_rows": len(development),
            "final_test_rows": len(final_test),
            "development_groups": len(set(groups.tolist())),
            "final_test_groups": len(set(test_groups.tolist())),
            "overlap": overlap,
            "group_identity_metadata": group_identity_metadata(data.loc[dev_ids]),
            "assignments": assignments,
        }
    OUT.mkdir(parents=True, exist_ok=True)
    before = OUT / "protected_snapshot_before.json"
    snapshot(before)
    result = {
        "dataset": {"path": str(DATASET.relative_to(ROOT)).replace("\\", "/"), "sha256": sha256(DATASET), "rows": len(data), "columns": len(data.columns)},
        "contract": {"version": V6_FOUNDATION_CONTRACT.version, "profiles": profiles},
        "split_manifest": str(MANIFEST.relative_to(ROOT)).replace("\\", "/"),
        "splits": splits,
        "final_holdout_used": False,
        "protected_snapshot_before": str(before.relative_to(ROOT)).replace("\\", "/"),
        "pass": all(not x["overlap"] for x in splits.values()),
    }
    (OUT / "phase3_preflight.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    return result


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--after-snapshot", type=Path)
    args = parser.parse_args()
    result = build_preflight()
    if args.after_snapshot:
        result["protected_after"] = compare_snapshot(OUT / "protected_snapshot_before.json", args.after_snapshot)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
