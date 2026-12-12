"""Extract full V6-relevant features from the four Excel source workbooks.

Read-only source processing. Outputs a full research workbook/CSV with original
columns preserved and normalized features/evidence appended. No trusted dataset,
contract, manifest or production artifact is modified.
"""
from __future__ import annotations

import hashlib
import json
import re
from collections import Counter
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from src.config.geo_constants import DISTRICT_COORDS, WARD_COORDS

WARD_TO_DISTRICTS: dict[str, set[str]] = {}
for _key in WARD_COORDS:
    _district, _ward = _key.split("||", 1)
    WARD_TO_DISTRICTS.setdefault(_ward.casefold(), set()).add(_district)

ROOT = Path(__file__).resolve().parent
DATA_ROOT = ROOT / "source" / "excel"
OUT = ROOT / "extracted_v6"

WORKBOOK_PROPERTY_TYPES = {
    "01_phong_tro_ha_noi.xlsx": "room",
    "02_can_ho_mini_ha_noi.xlsx": "mini_apartment",
    "03_nha_nguyen_can_ha_noi.xlsx": "house",
    "04_can_ho_chung_cu_ha_noi.xlsx": "apartment",
}

FILES = [DATA_ROOT / filename for filename in WORKBOOK_PROPERTY_TYPES]

UTILITY_PATTERNS: dict[str, list[str]] = {
    "has_ac": [r"điều\s*hòa", r"điều\s*hoà", r"máy\s*lạnh", r"\bac\b", r"air\s*condition"],
    "has_water_heater": [r"nóng\s*lạnh", r"bình\s*nóng\s*lạnh", r"nước\s*nóng", r"water\s*heater"],
    "has_parking": [r"chỗ\s*để\s*xe", r"để\s*xe", r"bãi\s*xe", r"gửi\s*xe", r"hầm\s*xe", r"gara", r"sạc\s*xe"],
    "has_wifi": [r"\bwifi\b", r"wi-fi", r"internet", r"mạng\s*(?:internet|wifi|cáp)"],
    "has_elevator": [r"thang\s*máy", r"elevator", r"lift"],
    "has_balcony": [r"ban\s*công", r"lô\s*gia", r"logia"],
    "has_private_bathroom": [r"wc\s*riêng", r"vệ\s*sinh\s*riêng", r"khép\s*kín", r"toilet\s*riêng", r"phòng\s*tắm\s*riêng"],
    "has_fingerprint": [r"vân\s*tay", r"khóa\s*từ", r"thẻ\s*từ", r"smart\s*lock"],
    "has_loft": [r"gác\s*xép", r"gác\s*lửng", r"gác\s*đúc", r"\bloft\b", r"mezzanine"],
    "free_hours": [r"giờ\s*giấc\s*tự\s*do", r"không\s*chung\s*chủ", r"24\s*/\s*24", r"tự\s*do"],
    "has_washing_machine": [r"máy\s*giặt", r"giặt\s*chung", r"giặt\s*riêng"],
    "has_fridge": [r"tủ\s*lạnh", r"tủ\s*mát", r"\bfridge\b"],
    "has_private_kitchen": [r"bếp\s*riêng", r"bếp\s*khép\s*kín", r"kệ\s*bếp", r"chậu\s*rửa", r"bếp\s*từ", r"máy\s*hút\s*mùi"],
    "has_pccc": [r"pccc", r"phòng\s*cháy", r"chữa\s*cháy", r"bình\s*cứu\s*hỏa", r"thoát\s*hiểm"],
    "has_security": [r"bảo\s*vệ", r"camera", r"an\s*ninh", r"khóa\s*cổng", r"bảo\s*an"],
    "has_tv": [r"\btivi\b", r"\btv\b", r"truyền\s*hình"],
    "has_sofa": [r"sofa", r"ghế\s*sofa"],
    "has_wardrobe": [r"tủ\s*quần\s*áo", r"tủ\s*áo", r"wardrobe"],
    "has_induction_stove": [r"bếp\s*từ", r"bếp\s*điện", r"bếp\s*đôi"],
    "has_hood": [r"hút\s*mùi", r"máy\s*hút\s*mùi"],
    "has_water_filter": [r"máy\s*lọc\s*nước", r"bình\s*lọc\s*nước", r"lọc\s*nước"],
    "has_drying_area": [r"sân\s*phơi", r"chỗ\s*phơi", r"phơi\s*đồ"],
}

def canonical_text(value: Any) -> str:
    import unicodedata
    text = clean(value).lower()
    return "".join(ch for ch in unicodedata.normalize("NFKD", text) if not unicodedata.combining(ch))


def utility_binary(text: str, patterns: list[str]) -> tuple[int, str, str]:
    normalized_text = canonical_text(text)
    normalized_patterns = [canonical_text(pattern) for pattern in patterns]
    matches = [m for pattern in normalized_patterns for m in re.finditer(re.escape(pattern), normalized_text, re.I)]
    if not matches:
        return 0, "not_mentioned_default_zero", ""
    evidence = [clean(text[max(0, m.start() - 60):m.end()]) for m in matches[:3]]
    return 1, "observed_present", " || ".join(evidence)


def clean(value: Any) -> str:
    if value is None or (isinstance(value, float) and np.isnan(value)):
        return ""
    return re.sub(r"\s+", " ", str(value)).strip()


def folded(value: Any) -> str:
    import unicodedata
    text = clean(value).lower()
    return "".join(ch for ch in unicodedata.normalize("NFKD", text) if not unicodedata.combining(ch))


def source_value(row: pd.Series, name: str) -> Any:
    if name in row.index:
        return row.get(name)
    return row.get(f"source_col__{name}")


def parse_price_range(value: Any) -> dict[str, Any]:
    text = clean(value)
    folded_text = folded(text).replace(",", ".")
    numbers: list[int] = []
    for match in re.finditer(r"(\d+(?:\.\d+)?)\s*(?:triệu|tr|million)", folded_text):
        numbers.append(int(float(match.group(1)) * 1_000_000))
    for match in re.finditer(r"(\d+(?:\.\d+)?)\s*(?:k|nghin|ngan)", folded_text):
        numbers.append(int(float(match.group(1)) * 1_000))
    if not numbers:
        for match in re.finditer(r"\b(\d{6,8})\b", folded_text.replace(".", "")):
            numbers.append(int(match.group(1)))
    numbers = [n for n in numbers if 500_000 <= n <= 80_000_000]
    if not numbers:
        return {"price_min_vnd": np.nan, "price_max_vnd": np.nan, "price_is_range": False, "price_parse_status": "unknown"}
    return {
        "price_min_vnd": min(numbers),
        "price_max_vnd": max(numbers),
        "price_is_range": len(set(numbers)) > 1,
        "price_parse_status": "observed",
    }


def parse_area(value: Any) -> dict[str, Any]:
    text = clean(value).replace(",", ".")
    numbers = []
    for match in re.finditer(r"(\d+(?:\.\d+)?)\s*m(?:2|²)\b", text, re.I):
        number = float(match.group(1))
        if 8 <= number <= 350:
            numbers.append(number)
    if not numbers:
        return {"area_min_m2": np.nan, "area_max_m2": np.nan, "area_is_range": False, "area_parse_status": "unknown"}
    return {"area_min_m2": min(numbers), "area_max_m2": max(numbers), "area_is_range": len(set(numbers)) > 1, "area_parse_status": "observed"}


def parse_integer(patterns: list[str], text: str) -> float:
    for pattern in patterns:
        match = re.search(pattern, text, re.I)
        if match:
            number = int(match.group(1))
            if 0 <= number <= 100:
                return float(number)
    return np.nan


def parse_layout(text: str) -> str:
    value = folded(text)
    if re.search(r"3\s*(?:pn|ngu|ngu 1 khach)|3n1k|3n2k", value):
        return "3n1k_or_3n2k"
    if re.search(r"2\s*(?:pn|ngu|ngu 1 khach)|2n1k|2n2k", value):
        return "2n1k_or_2n2k"
    if re.search(r"1\s*(?:pn|ngu|ngu 1 khach)|1n1k|1k1n|1 ngu 1 bep", value):
        return "1n1k"
    if "studio" in value or "khep kin" in value:
        return "studio_enclosed"
    if "gac" in value or "duplex" in value:
        return "compact_loft"
    return "unknown"


def normalize_property_type(category: Any, title: Any, source_file: str) -> tuple[str, str]:
    raw = folded(category)
    title_text = folded(title)
    if "can ho mini" in raw or "chung cu mini" in raw or "ccmn" in raw:
        return "mini_apartment", "source_category"
    if "phong tro" in raw or "nha tro" in raw:
        return "room", "source_category"
    if "nha nguyen can" in raw or "cho thue nha" in raw:
        return "house", "source_category"
    if "can ho chung cu" in raw or "chung cu" in raw:
        return "apartment", "source_category"
    if "mini" in title_text or "ccmn" in title_text:
        return "uncertain", "title_only_not_sufficient"
    return "uncertain", "unknown_category"


def canonical_district(value: Any) -> str:
    text = clean(value)
    return re.sub(r"^(quận|huyện|thị xã|thành phố)\s+", "", text, flags=re.I).strip()


def canonical_text(value: Any) -> str:
    import unicodedata
    text = clean(value).lower()
    return "".join(ch for ch in unicodedata.normalize("NFKD", text) if not unicodedata.combining(ch))


def utility_binary(text: str, patterns: list[str]) -> tuple[int, str, str]:
    normalized_text = canonical_text(text)
    normalized_patterns = [canonical_text(pattern) for pattern in patterns]
    matches = [
        match
        for pattern in normalized_patterns
        for match in re.finditer(pattern, normalized_text, re.I)
    ]
    if not matches:
        return 0, "not_mentioned_default_zero", ""
    evidence = [match.group(0) for match in matches[:3]]
    return 1, "observed_present", " || ".join(evidence)


def resolve_district(raw_district: Any, ward: Any, address: Any) -> tuple[str, str]:
    direct = canonical_district(raw_district)
    if direct and direct.lower() not in {"nan", "none", "unknown"}:
        return direct, "source_column"
    ward_text = clean(ward)
    ward_key = re.sub(r"^(phường|xã|thị trấn)\s+", "", ward_text, flags=re.I).strip().casefold()
    candidates = WARD_TO_DISTRICTS.get(ward_key, set())
    if len(candidates) == 1:
        return canonical_district(next(iter(candidates))), "ward_mapping"
    address_text = clean(address)
    for district in DISTRICT_COORDS:
        if re.search(r"\b" + re.escape(district) + r"\b", address_text, flags=re.I):
            return canonical_district(district), "address_observed"
    return "", "unknown"


def extract_row(row: pd.Series, source_file: str, row_number: int) -> dict[str, Any]:
    original = {f"source_col__{column}": row[column] for column in row.index}
    title = clean(source_value(row, "Tiêu đề"))
    description = clean(source_value(row, "Thông tin mô tả"))
    utility_text = clean(source_value(row, "Tiện ích nổi bật"))
    specs_text = clean(source_value(row, "Thông số và chi phí"))
    combined = clean(" ".join(x for x in (title, description, utility_text, specs_text) if x))
    observed_address = clean(source_value(row, "Địa chỉ"))
    observed_ward = clean(source_value(row, "Phường / xã"))
    observed_district = clean(source_value(row, "Quận / huyện"))
    observed_district, district_resolution = resolve_district(observed_district, observed_ward, observed_address)
    observed_city = clean(source_value(row, "Thành phố"))
    observed_category = source_value(row, "Danh mục tại nguồn")
    observed_source = source_value(row, "Nguồn")
    observed_id = source_value(row, "Mã tin")
    observed_url = source_value(row, "URL tin")
    observed_date = source_value(row, "Ngày đăng")
    source_category = clean(observed_category)
    workbook_type = WORKBOOK_PROPERTY_TYPES.get(source_file, "uncertain")
    property_type = workbook_type
    type_source = "workbook_source"
    category_conflict = bool(source_category and normalize_property_type(source_category, title, source_file)[0] not in (workbook_type, "uncertain"))
    price = parse_price_range(source_value(row, "Giá niêm yết"))
    if np.isnan(price["price_min_vnd"]):
        price = parse_price_range(combined)
    area = parse_area(source_value(row, "Diện tích"))
    if np.isnan(area["area_min_m2"]):
        area = parse_area(combined)
    identity_text = "|".join([clean(observed_id), clean(observed_url), title, observed_address, str(price["price_min_vnd"])])
    record = {
        **original,
        "research_source_file": source_file,
        "research_row_number": row_number,
        "source_name": clean(observed_source),
        "listing_id_observed": clean(observed_id),
        "source_url_observed": clean(observed_url),
        "title_observed": title,
        "address_observed": observed_address,
        "ward_observed": observed_ward,
        "district_observed": observed_district,
        "district_resolution": district_resolution,
        "city_observed": observed_city,
        "property_type_research": property_type,
        "property_type_source": type_source,
        "source_category_observed": source_category,
        "property_type_category_conflict": category_conflict,
        "unit_layout_type_research": parse_layout(combined),
        **price,
        **area,
        "bedrooms_extracted": parse_integer([r"(\d+)\s*(?:pn|phòng ngủ|ngủ)\b"], combined),
        "bathrooms_extracted": parse_integer([r"(\d+)\s*(?:wc|phòng tắm|toilet|vệ sinh)\b"], combined),
        "floor_extracted": parse_integer([r"(?:tầng|lầu)\s*(\d+)"], combined),
        "total_floors_extracted": parse_integer([r"(\d+)\s*tầng"], combined),
        "record_hash": hashlib.sha256(identity_text.encode("utf-8")).hexdigest(),
        "extraction_version": "excel_v6_workbook_source_binary_utility_v3",
        "source_date_observed": clean(observed_date),
        "final_holdout_used": False,
        "trusted_dataset_changed": False,
    }
    for feature, patterns in UTILITY_PATTERNS.items():
        value, state, evidence = utility_binary(combined, patterns)
        record[feature] = value
        record[f"{feature}__state"] = state
        record[f"{feature}__evidence"] = evidence
        record[f"{feature}__source"] = "title_description_amenities_specs" if state == "observed_present" else "not_mentioned_or_explicit_absence"
    return record


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    rows: list[dict[str, Any]] = []
    workbook_summary: list[dict[str, Any]] = []
    for path in FILES:
        frame = pd.read_excel(path, sheet_name="Tin đăng")
        before = len(rows)
        for row_number, (_, row) in enumerate(frame.iterrows(), start=2):
            rows.append(extract_row(row, path.name, row_number))
        workbook_summary.append({"file": path.name, "rows": len(frame), "extracted_rows": len(rows) - before, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
    output_frame = pd.DataFrame(rows)
    output_frame.to_csv(OUT / "all_listings_with_extracted_features.csv", index=False, encoding="utf-8-sig")
    unique_frame = output_frame.drop_duplicates(subset=["record_hash"], keep="first")
    unique_frame.to_csv(OUT / "unique_listings_with_extracted_features.csv", index=False, encoding="utf-8-sig")
    utility_coverage = []
    for feature in UTILITY_PATTERNS:
        utility_coverage.append({"feature": feature, "present_1": int((output_frame[feature] == 1).sum()), "absent_or_unmentioned_0": int((output_frame[feature] == 0).sum()), "coverage": 1.0, "rule": "any_positive_evidence_is_1_else_0"})
    summary = {
        "workbooks": workbook_summary,
        "total_rows": len(output_frame),
        "unique_record_hashes": int(output_frame["record_hash"].nunique()),
        "duplicate_rows_by_record_hash": int(len(output_frame) - output_frame["record_hash"].nunique()),
        "property_type_counts": output_frame["property_type_research"].value_counts(dropna=False).to_dict(),
        "layout_counts": output_frame["unit_layout_type_research"].value_counts(dropna=False).to_dict(),
        "district_counts": output_frame["district_observed"].replace("", np.nan).value_counts(dropna=False).to_dict(),
        "utility_coverage": utility_coverage,
        "price_range_observed": {"min": float(output_frame["price_min_vnd"].min()), "max": float(output_frame["price_max_vnd"].max())},
        "area_coverage": float(output_frame["area_min_m2"].notna().mean()),
        "original_columns_preserved": True,
        "source_pii_raw_fields_preserved_in_prefixed_columns": True,
        "trusted_dataset_changed": False,
        "final_holdout_used": False,
    }
    (OUT / "extraction_summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    pd.DataFrame(utility_coverage).to_csv(OUT / "utility_coverage.csv", index=False)
    print(json.dumps(summary, ensure_ascii=False, indent=2, default=str))


if __name__ == "__main__":
    main()
