"""Data-quality helpers for ML location and feature provenance.

Unknown values are deliberately kept unknown.  This module never maps a
missing district to a real district and never treats an absent amenity as 0.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Any, Dict, Iterable, Optional, Tuple

import pandas as pd

DISTRICTS = (
    "Cầu Giấy", "Đống Đa", "Thanh Xuân", "Nam Từ Liêm", "Bắc Từ Liêm",
    "Ba Đình", "Hai Bà Trưng", "Hoàng Mai", "Hà Đông", "Tây Hồ",
    "Long Biên", "Hoàn Kiếm", "Thanh Trì", "Hoài Đức", "Gia Lâm", "Đông Anh",
)

# Stronger than substring matching: the token must be a known district name.
_DISTRICT_ALIASES = {
    "cau giay": "Cầu Giấy", "cầu giấy": "Cầu Giấy",
    "dong da": "Đống Đa", "đống đa": "Đống Đa",
    "thanh xuan": "Thanh Xuân", "thanh xuân": "Thanh Xuân",
    "nam tu liem": "Nam Từ Liêm", "nam từ liêm": "Nam Từ Liêm",
    "bac tu liem": "Bắc Từ Liêm", "bắc từ liêm": "Bắc Từ Liêm",
    "ba dinh": "Ba Đình", "ba đình": "Ba Đình",
    "hai ba trung": "Hai Bà Trưng", "hai bà trưng": "Hai Bà Trưng",
    "hoang mai": "Hoàng Mai", "hoàng mai": "Hoàng Mai",
    "ha dong": "Hà Đông", "hà đông": "Hà Đông",
    "tay ho": "Tây Hồ", "tây hồ": "Tây Hồ",
    "long bien": "Long Biên", "long biên": "Long Biên",
    "hoan kiem": "Hoàn Kiếm", "hoàn kiếm": "Hoàn Kiếm",
    "thanh tri": "Thanh Trì", "thanh trì": "Thanh Trì",
    "hoai duc": "Hoài Đức", "hoài đức": "Hoài Đức",
    "gia lam": "Gia Lâm", "gia lâm": "Gia Lâm",
    "dong anh": "Đông Anh", "đông anh": "Đông Anh",
}


def _fold(value: Any) -> str:
    text = unicodedata.normalize("NFKD", str(value or ""))
    return "".join(ch for ch in text if not unicodedata.combining(ch)).lower()


def normalize_district(value: Any) -> Optional[str]:
    """Return a canonical district only when the input is unambiguous."""
    if value is None or pd.isna(value):
        return None
    raw = str(value).strip()
    if not raw or raw.lower() in {"nan", "none", "unknown", "chưa rõ", "n/a"}:
        return None
    folded = _fold(raw)
    folded = re.sub(r"^(?:quan|huyen|thi xa|q\.|h\.)\s*", "", folded).strip()
    exact = _DISTRICT_ALIASES.get(folded)
    if exact:
        return exact
    matches = [name for name in DISTRICTS if _fold(name) == folded]
    return matches[0] if len(matches) == 1 else None


def extract_district_evidence(*values: Any) -> Tuple[Optional[str], str, float]:
    """Extract a district only from an exact/unique known-name occurrence.

    Returns (district, source, confidence).  Ambiguous or absent evidence is
    represented by (None, "unknown", 0.0).
    """
    for value in values:
        if value is None or pd.isna(value):
            continue
        normalized = normalize_district(value)
        if normalized:
            return normalized, "structured", 1.0
        folded = _fold(value)
        hits = [
            name for name in DISTRICTS
            if re.search(r"(?<!\w)" + re.escape(_fold(name)) + r"(?!\w)", folded)
        ]
        if len(set(hits)) == 1:
            return hits[0], "text_evidence", 0.85
        if len(set(hits)) > 1:
            return None, "conflict", 0.0
    return None, "unknown", 0.0


def normalize_binary(value: Any) -> Optional[int]:
    if value is None or pd.isna(value) or str(value).strip().lower() in {"", "nan", "none", "unknown", "null"}:
        return None
    try:
        number = int(float(value))
    except (TypeError, ValueError):
        return None
    return 1 if number >= 1 else 0


def numeric_or_none(value: Any, minimum: Optional[float] = None, maximum: Optional[float] = None):
    if value is None or pd.isna(value):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if minimum is not None and number < minimum:
        return None
    if maximum is not None and number > maximum:
        return None
    return int(number) if number.is_integer() else number


def infer_numeric_from_text(text: Any, patterns: Iterable[str], minimum: float = 0, maximum: float = 100) -> Tuple[Optional[float], str, float]:
    text = str(text or "")
    for pattern in patterns:
        match = re.search(pattern, text, flags=re.IGNORECASE)
        if match:
            value = numeric_or_none(match.group(1), minimum, maximum)
            if value is not None:
                return value, "text_evidence", 0.8
    return None, "unknown", 0.0


def infer_row_provenance(row: pd.Series) -> Dict[str, Any]:
    """Build provenance fields without fabricating missing values."""
    title = row.get("raw_title", "")
    description = row.get("description", "")
    url = row.get("source_url", "")
    text = f"{title} {description} {url}"

    structured_district = normalize_district(row.get("district"))
    if structured_district:
        district, district_source, district_confidence = structured_district, "structured", 1.0
    else:
        # A title can mention several places (including nearby landmarks). Keep
        # the location unknown rather than treating a mention as an address.
        district, district_source, district_confidence = None, "unknown", 0.0

    floor = numeric_or_none(row.get("floor"), 1, 100)
    floor_source, floor_confidence = ("structured", 1.0) if floor is not None else ("unknown", 0.0)
    if floor is None:
        floor, floor_source, floor_confidence = infer_numeric_from_text(
            text, (r"(?:tầng|floor|lầu)\s*(\d{1,2})",), 1, 100
        )

    total_floors = numeric_or_none(row.get("total_floors"), 1, 150)
    total_source, total_confidence = ("structured", 1.0) if total_floors is not None else ("unknown", 0.0)
    if total_floors is None:
        total_floors, total_source, total_confidence = infer_numeric_from_text(
            text, (r"(?:nhà|tòa|toà)\s*(\d{1,2})\s*tầng", r"(\d{1,2})\s*tầng"), 1, 150
        )

    result: Dict[str, Any] = {
        "district": district,
        "district_source": district_source,
        "district_confidence": district_confidence,
        "is_district_missing": int(district is None),
        "floor": floor,
        "floor_source": floor_source,
        "floor_confidence": floor_confidence,
        "is_floor_missing": int(floor is None),
        "total_floors": total_floors,
        "total_floors_source": total_source,
        "total_floors_confidence": total_confidence,
        "is_total_floors_missing": int(total_floors is None),
    }

    amenity_columns = (
        "has_ac", "has_water_heater", "has_parking", "has_wifi", "has_elevator",
        "has_balcony", "has_private_bathroom", "has_fingerprint", "has_loft",
        "free_hours", "has_washing_machine", "has_fridge",
    )
    for column in amenity_columns:
        value = normalize_binary(row.get(column))
        result[column] = value
        result[f"{column}_source"] = "structured" if value is not None else "unknown"
        result[f"is_{column}_missing"] = int(value is None)

    return result
