"""Build a provenance-preserving ML dataset without fabricating defaults.

Input is raw_crawled_v5.csv. Existing raw and clean datasets are never
modified. Rows with unknown/conflicting location are retained in a quarantine
file and are excluded from the trusted training output by default.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Tuple

import pandas as pd

import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from ml.data_pipeline.data_quality import infer_row_provenance, normalize_binary

BASE_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = BASE_DIR / "data"
DEFAULT_INPUT = DATA_DIR / "raw" / "raw_crawled_v5.csv"
DEFAULT_TRUSTED = DATA_DIR / "processed" / "clean_dataset_v6_trusted.csv"
DEFAULT_QUARANTINE = DATA_DIR / "quarantine" / "clean_dataset_v6_quarantine.csv"
DEFAULT_REPORT = DATA_DIR / "reports" / "clean_dataset_v6_audit.json"

ALLOWED_TYPES = {"Phòng trọ", "Nhà nguyên căn", "Căn hộ chung cư", "Căn hộ mini"}


def _normalize_ward(value):
    if value is None or pd.isna(value):
        return None
    value = str(value).strip()
    if not value or value.lower() in {"nan", "none", "unknown", "chưa rõ"}:
        return None
    return value


def _prepare_row(row: pd.Series) -> dict:
    result = row.to_dict()
    provenance = infer_row_provenance(row)
    raw_district = row.get("district")
    district = provenance["district"]
    result["raw_district"] = raw_district
    result["district"] = district
    result["district_source"] = provenance["district_source"]
    result["district_confidence"] = provenance["district_confidence"]
    result["is_district_missing"] = provenance["is_district_missing"]
    result["ward"] = _normalize_ward(row.get("ward"))
    result["ward_source"] = "structured" if result["ward"] else "unknown"
    result["ward_confidence"] = 1.0 if result["ward"] else 0.0
    result["is_ward_missing"] = int(result["ward"] is None)
    for field in (
        "floor", "total_floors", "bedrooms", "bathrooms",
        "has_ac", "has_water_heater", "has_parking", "has_wifi",
        "has_elevator", "has_balcony", "has_private_bathroom",
        "has_fingerprint", "has_loft", "free_hours",
        "has_washing_machine", "has_fridge",
    ):
        if field in provenance:
            result[field] = provenance[field]
        elif field.startswith("has_") or field == "free_hours":
            result[field] = normalize_binary(row.get(field))
        else:
            result[field] = row.get(field)
    for field in ("bedrooms", "bathrooms"):
        parsed = pd.to_numeric(result.get(field), errors="coerce")
        result[field] = parsed if pd.notna(parsed) and parsed >= 1 else None
        result[f"{field}_source"] = "structured" if result[field] is not None else "unknown"
        result[f"is_{field}_missing"] = int(result[field] is None)
    for field in ("floor", "total_floors"):
        result[f"{field}_source"] = provenance.get(f"{field}_source", "structured" if pd.notna(result[field]) else "unknown")
        result[f"{field}_confidence"] = provenance.get(f"{field}_confidence", 1.0 if pd.notna(result[field]) else 0.0)
        result[f"is_{field}_missing"] = int(pd.isna(result[field]))
    for field in (
        "has_ac", "has_water_heater", "has_parking", "has_wifi", "has_elevator",
        "has_balcony", "has_private_bathroom", "has_fingerprint", "has_loft",
        "free_hours", "has_washing_machine", "has_fridge",
    ):
        # Crawled 0 can mean either "confirmed absent" or "not mentioned".
        # Without a per-field crawler provenance marker we cannot tell which.
        if result[field] == 0:
            result[field] = None
            result[f"{field}_source"] = "unverified_zero"
        else:
            result[f"{field}_source"] = "structured" if pd.notna(result[field]) else "unknown"
        result[f"is_{field}_missing"] = int(pd.isna(result[field]))
    return result


def classify(row: dict) -> Tuple[str, str]:
    if row.get("property_type") not in ALLOWED_TYPES:
        return "rejected", "unsupported_property_type"
    if pd.isna(row.get("price_vnd")) or pd.isna(row.get("area_m2")):
        return "rejected", "missing_target_or_area"
    if row.get("district") is None:
        return "quarantine", "unknown_district"
    if row.get("ward") is None:
        return "quarantine", "unknown_ward"
    ward = str(row["ward"]).strip()
    if ward.lower().startswith(("phường trung tâm", "trung tâm ")):
        return "quarantine", "synthetic_ward"
    ward_body = ward
    for prefix in ("Phường ", "Xã ", "Thị trấn "):
        if ward_body.lower().startswith(prefix.lower()):
            ward_body = ward_body[len(prefix):].strip()
            break
    if ward_body.casefold() == str(row["district"]).casefold():
        return "quarantine", "district_used_as_ward"
    if row.get("district_source") == "conflict":
        return "quarantine", "district_conflict"
    return "trusted", "validated_location"


def build_dataset(input_path: Path, trusted_path: Path, quarantine_path: Path, report_path: Path):
    df = pd.read_csv(input_path)
    rows = []
    for _, row in df.iterrows():
        prepared = _prepare_row(row)
        status, reason = classify(prepared)
        prepared["quality_status"] = status
        prepared["quality_reason"] = reason
        rows.append(prepared)
    out = pd.DataFrame(rows)
    trusted = out[out["quality_status"] == "trusted"].copy()
    quarantine = out[out["quality_status"] != "trusted"].copy()
    trusted.to_csv(trusted_path, index=False, encoding="utf-8")
    quarantine.to_csv(quarantine_path, index=False, encoding="utf-8")
    report = {
        "input": str(input_path),
        "rows_input": int(len(out)),
        "rows_trusted": int(len(trusted)),
        "rows_quarantine": int(len(quarantine)),
        "quality_status": out["quality_status"].value_counts(dropna=False).to_dict(),
        "quality_reason": out["quality_reason"].value_counts(dropna=False).to_dict(),
        "district_source": out["district_source"].value_counts(dropna=False).to_dict(),
        "ward_missing": int(out["is_ward_missing"].sum()),
        "district_missing": int(out["is_district_missing"].sum()),
        "feature_missing": {
            col: int(pd.to_numeric(out[col], errors="coerce").fillna(0).sum())
            for col in out.columns
            if col.startswith("is_") and col.endswith("_missing")
        },
    }
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT)
    parser.add_argument("--trusted", type=Path, default=DEFAULT_TRUSTED)
    parser.add_argument("--quarantine", type=Path, default=DEFAULT_QUARANTINE)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT)
    args = parser.parse_args()
    build_dataset(args.input, args.trusted, args.quarantine, args.report)
