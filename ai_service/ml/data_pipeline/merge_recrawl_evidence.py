"""Merge only explicit recrawl evidence into an audit sidecar.

This never modifies raw/clean datasets. It flags evidence needing manual review
instead of silently promoting a ward or district.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

BASE = Path(__file__).resolve().parents[2]
DEFAULT_INPUTS = [
    BASE / "data" / "processed" / "recrawl_verification_v6.jsonl",
    BASE / "data" / "processed" / "recrawl_verification_v6_round2.jsonl",
]
DEFAULT_OUTPUT = BASE / "data" / "processed" / "recrawl_verification_v6_merged.jsonl"
DEFAULT_REPORT = BASE / "data" / "reports" / "recrawl_verification_v6_merged_report.json"


def merge(inputs, output, report):
    records = []
    seen = set()
    for path in inputs:
        if not path.exists():
            continue
        for line in path.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            item = json.loads(line)
            key = item.get("listing_id") or item.get("source_url")
            if key in seen:
                continue
            seen.add(key)
            records.append(item)

    summary = {"records": len(records), "parsed": 0, "explicit_updates": 0,
               "district_evidence": 0, "ward_evidence": 0, "floor_evidence": 0,
               "total_floors_evidence": 0, "amenity_evidence": 0,
               "manual_review": 0, "conflicting_evidence": 0}
    merged = []
    for item in records:
        facts = item.get("facts") or {}
        if item.get("status") != "parsed":
            merged.append(item)
            continue
        summary["parsed"] += 1
        evidence = {"listing_id": item.get("listing_id"), "source_url": item.get("source_url"),
                    "source": item.get("source"), "original_quality_reason": item.get("original_quality_reason"),
                    "fetched_at": item.get("fetched_at"), "facts": facts, "updates": {},
                    "review": []}
        for field in ("district", "ward", "floor", "total_floors"):
            value = facts.get(field)
            if value is not None:
                evidence["updates"][field] = value
                summary[f"{field}_evidence"] += 1
        for name, fact in (facts.get("amenities") or {}).items():
            if fact.get("value") in (0, 1):
                evidence["updates"][name] = fact["value"]
                summary["amenity_evidence"] += 1
        if evidence["updates"]:
            summary["explicit_updates"] += 1
        if facts.get("district") and facts.get("district_agrees_with_existing") is False:
            evidence["review"].append("district_conflict_with_existing")
            summary["conflicting_evidence"] += 1
        if facts.get("ward") and str(facts["ward"]).casefold() in str(facts.get("district") or "").casefold():
            evidence["review"].append("ward_same_as_district_manual_review")
        if facts.get("district") and facts.get("district_source") != "structured_address":
            evidence["review"].append("district_not_from_structured_address")
        if evidence["review"]:
            summary["manual_review"] += 1
        merged.append(evidence)
    output.write_text("".join(json.dumps(item, ensure_ascii=False) + "\n" for item in merged), encoding="utf-8")
    report.write_text(json.dumps({"inputs": [str(path) for path in inputs], "output": str(output), **summary}, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", action="append", type=Path)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT)
    args = parser.parse_args()
    merge(args.input or DEFAULT_INPUTS, args.output, args.report)
