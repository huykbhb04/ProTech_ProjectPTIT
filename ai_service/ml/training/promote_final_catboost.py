"""Promote the validated CatBoost-only bundle into an isolated final product directory."""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parents[2]
SOURCE = BASE / "models" / "candidates" / "final_catboost_20261207T000000Z"
DESTINATION = BASE / "models" / "final_production"
REPORT = BASE / "ml" / "reports" / "final_catboost_clean_20261206T102658Z" / "summary.csv"
if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

SEGMENT_LIMITATIONS = {
    "Phòng trọ": None,
    "Căn hộ mini": "Dữ liệu mới thiếu bedrooms/bathrooms/floor; kết quả chỉ phù hợp gợi ý tham khảo.",
    "Căn hộ chung cư": "CatBoost chưa vượt Ridge control; phân khúc cao cấp và thông tin dự án còn hạn chế.",
    "Nhà nguyên căn": "Thiếu diện tích đất, mặt tiền, độ rộng ngõ và tình trạng sửa chữa; sai số còn cao.",
}


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def promote(source: Path, destination: Path) -> dict[str, object]:
    if destination.exists():
        raise FileExistsError(f"final production directory already exists: {destination}")
    source_manifest = json.loads((source / "v6_manifest.json").read_text(encoding="utf-8"))
    destination.mkdir(parents=True)
    segments: dict[str, object] = {}
    promotion_segments: dict[str, object] = {}
    for segment, config in source_manifest["segments"].items():
        artifact_name = config["artifact"]
        metadata_name = config["metadata"]
        shutil.copy2(source / artifact_name, destination / artifact_name)
        shutil.copy2(source / metadata_name, destination / metadata_name)
        limitation = SEGMENT_LIMITATIONS[segment]
        status = "READY" if limitation is None else "READY_WITH_TAIL_LIMITATION"
        segments[segment] = {
            **config,
            "status": status,
            "research_only": False,
            "production_tier": "final_catboost_product",
            "limitation": limitation,
            "tail_warning_message": limitation,
        }
        relative_artifact = f"models/final_production/{artifact_name}"
        promotion_segments[segment] = {
            "profile_id": config["profile_id"],
            "status": status,
            "algorithm": "CatBoost",
            "config_id": config["config_id"],
            "artifact": relative_artifact,
            "artifact_sha256": sha256(destination / artifact_name),
            "metadata": f"models/final_production/{metadata_name}",
            "limitation": limitation,
        }
    manifest = {
        "version": "final_catboost_product_1",
        "contract_version": source_manifest["contract_version"],
        "builder_lifecycle_version": source_manifest["builder_lifecycle_version"],
        "source_dataset": source_manifest["source_dataset"],
        "dataset_sha256": source_manifest["dataset_sha256"],
        "rows": source_manifest["rows"],
        "selection_report": "ml/reports/final_catboost_clean_20261206T102658Z/summary.csv",
        "challenger_report": "ml/reports/final_challenger_clean_20261206T102658Z/summary.csv",
        "segments": segments,
        "primary_algorithm": "CatBoost",
        "production_status": "FINAL_PRODUCT_WITH_DOCUMENTED_LIMITATIONS",
        "rollback_dir": "models/v6_production",
    }
    manifest_path = destination / "v6_manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    record = {
        "record_version": "final_catboost_promotion_1",
        "recorded_at": "2026-12-07",
        "approval_status": "FINAL_PRODUCT_WITH_DOCUMENTED_LIMITATIONS",
        "production_tier": "final_catboost_product",
        "manifest_path": "models/final_production/v6_manifest.json",
        "manifest_sha256": sha256(manifest_path),
        "dataset": {"path": source_manifest["source_dataset"], "sha256": source_manifest["dataset_sha256"], "rows": source_manifest["rows"]},
        "segments": promotion_segments,
        "rollback": {"directory": "models/v6_production", "preserved": True},
    }
    record_path = destination / "V6_PROMOTION_RECORD.json"
    record_path.write_text(json.dumps(record, ensure_ascii=False, indent=2), encoding="utf-8")
    result = {"destination": str(destination), "manifest_sha256": sha256(manifest_path), "promotion_record_sha256": sha256(record_path), "segments": promotion_segments, "rollback_preserved": True}
    (destination / "FINAL_PACKAGE_REPORT.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, default=SOURCE)
    parser.add_argument("--destination", type=Path, default=DESTINATION)
    args = parser.parse_args()
    promote(args.source, args.destination)
