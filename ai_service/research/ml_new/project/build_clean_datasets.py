"""Build four independent ML-new datasets from extracted_v6 only.

Strict policy:
- read only extracted_v6/unique_listings_with_extracted_features.csv;
- never train, import V6 code, or deploy a model/API;
- quarantine every invalid row with explicit reasons;
- write model datasets containing only target, configured features, and identity.
"""
from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit, urlunsplit

import numpy as np
import pandas as pd


ROOT = Path(__file__).resolve().parent
SRC = ROOT / "extracted_v6" / "unique_listings_with_extracted_features.csv"
OUT = ROOT / "datasets"
MIN_RENT = 1_500_000
MAX_RANGE_RATIO = 1.5

SOURCE_TYPES = {
    "01_phong_tro_ha_noi.xlsx": "room",
    "02_can_ho_mini_ha_noi.xlsx": "mini_apartment",
    "03_nha_nguyen_can_ha_noi.xlsx": "house",
    "04_can_ho_chung_cu_ha_noi.xlsx": "apartment",
}

UTILITY_FEATURES = [
    "has_ac", "has_water_heater", "has_parking", "has_wifi", "has_elevator",
    "has_balcony", "has_private_bathroom", "has_fingerprint", "has_loft",
    "free_hours", "has_washing_machine", "has_fridge", "has_private_kitchen",
    "has_pccc", "has_security", "has_tv", "has_sofa", "has_wardrobe",
    "has_induction_stove", "has_hood", "has_water_filter", "has_drying_area",
]

BASE_LOCATION = ["district_observed", "ward_observed"]
STRUCTURE = [
    "area_m2", "bedrooms_extracted", "bathrooms_extracted",
    "floor_extracted", "total_floors_extracted",
]

SEGMENT_FEATURES = {
    "room": BASE_LOCATION + [
        "area_m2", "bathrooms_extracted", "floor_extracted", "has_ac",
        "has_water_heater", "has_parking", "has_wifi", "has_private_bathroom",
        "has_loft", "free_hours", "has_washing_machine", "has_fridge",
        "has_security",
    ],
    "mini_apartment": BASE_LOCATION + STRUCTURE + [
        "unit_layout_type_research", "has_ac", "has_water_heater", "has_parking",
        "has_wifi", "has_elevator", "has_balcony", "has_private_bathroom",
        "has_fingerprint", "has_loft", "has_washing_machine", "has_fridge",
        "has_private_kitchen", "has_pccc", "has_security", "has_wardrobe",
        "has_induction_stove", "has_hood",
    ],
    "house": BASE_LOCATION + STRUCTURE + [
        "has_ac", "has_water_heater", "has_parking", "has_wifi", "has_balcony",
        "has_security", "has_wardrobe", "has_fridge", "has_pccc",
    ],
    "apartment": BASE_LOCATION + STRUCTURE + [
        "has_ac", "has_water_heater", "has_parking", "has_wifi", "has_elevator",
        "has_balcony", "has_private_bathroom", "has_fingerprint",
        "has_washing_machine", "has_fridge", "has_security", "has_pccc",
        "has_wardrobe",
    ],
}

IDENTITY_COLUMNS = [
    "record_hash", "listing_id_observed", "source_url_observed",
    "research_source_file", "research_row_number",
]

REQUIRED_COLUMNS = {
    "research_source_file", "price_min_vnd", "price_max_vnd", "price_is_range",
    "area_min_m2", "record_hash", "listing_id_observed", "source_url_observed",
    "title_observed", "source_col__Giá niêm yết", "source_col__Thông tin mô tả",
    "source_col__Thông số và chi phí", "research_row_number", *UTILITY_FEATURES,
    *BASE_LOCATION, "bedrooms_extracted", "bathrooms_extracted",
    "floor_extracted", "total_floors_extracted", "unit_layout_type_research",
}

MODEL_COLUMNS_BY_SEGMENT = {
    segment: list(dict.fromkeys(
        ["monthly_total_rent_vnd", "price_target_method"]
        + features
        + IDENTITY_COLUMNS
    ))
    for segment, features in SEGMENT_FEATURES.items()
}

# A money amount must have a currency unit. This prevents phrases such as
# "từ 3 người" from being interpreted as a starting price.
NUMBER_RE = r"(?:\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)"
CURRENCY_RE = (
    r"(?:triệu\s*(?:đồng)?|trieu\s*(?:dong)?|nghìn|nghin|ngàn|ngan|"
    r"vnd|vnđ|đồng|dong|triệu|tr|k|đ)"
)
MONEY_RE = rf"{NUMBER_RE}\s*{CURRENCY_RE}"
MONTH_WORD_RE = r"(?:tháng|thang|month|monthly)"

MONTHLY_AMOUNT_RE = re.compile(
    rf"(?<!\w){MONEY_RE}\s*(?:/|\s+|mỗi\s+|moi\s+|một\s+|mot\s+)?"
    rf"{MONTH_WORD_RE}(?!\w)",
    re.IGNORECASE,
)
RANGE_MONTHLY_AMOUNT_RE = re.compile(
    rf"(?<!\w)(?:{MONEY_RE}|{NUMBER_RE})\s*[-–—]\s*{MONEY_RE}\s*"
    rf"(?:/|\s+|mỗi\s+|moi\s+)?{MONTH_WORD_RE}(?!\w)",
    re.IGNORECASE,
)
FROM_PRICE_RE = re.compile(
    rf"\b(?:từ|tu|from|starting)\s*{MONEY_RE}(?!\w)",
    re.IGNORECASE,
)

RENT_ANCHOR_RE = re.compile(
    r"\b(?:giá thuê|gia thue|tiền thuê|tien thue|giá phòng|gia phong|"
    r"tiền phòng|tien phong|cho thuê|cho thue|thuê phòng|thue phong|"
    r"thuê căn|thue can|rent|rental price|monthly rent)\b",
    re.IGNORECASE,
)
UTILITY_RE = re.compile(
    r"\b(?:điện|dien|nước|nuoc|wifi|internet|dịch vụ|dich vu|"
    r"phí dịch vụ|phi dich vu|quản lý|quan ly|gửi xe|gui xe|"
    r"giữ xe|giu xe|rác|rac|vệ sinh|ve sinh|truyền hình|truyen hinh)\b",
    re.IGNORECASE,
)
DEPOSIT_RE = re.compile(
    r"\b(?:đặt cọc|dat coc|tiền cọc|tien coc|cọc trước|coc truoc|deposit|cọc|coc)\b",
    re.IGNORECASE,
)
SALE_RE = re.compile(
    r"\b(?:bán nhà|ban nha|bán căn hộ|ban can ho|cần bán|can ban|"
    r"giá bán|gia ban|mua bán|mua ban|chuyển nhượng|chuyen nhuong)\b",
    re.IGNORECASE,
)
PER_PERSON_RE = re.compile(
    r"(?:\b(?:mỗi người|moi nguoi|đầu người|dau nguoi|per person|per head)\b|"
    r"/\s*(?:người|nguoi|person|head)\b)",
    re.IGNORECASE,
)
PER_BED_RE = re.compile(
    r"(?:\b(?:mỗi giường|moi giuong|per bed)\b|"
    r"/\s*(?:giường|giuong|bed)\b)",
    re.IGNORECASE,
)
NON_MONTHLY_RE = re.compile(
    r"(?:/|\b(?:mỗi|moi|theo)\s*)"
    r"(?:ngày|ngay|tuần|tuan|giờ|gio)\b",
    re.IGNORECASE,
)
TEXT_MONEY_RE = re.compile(
    r"(?P<number>\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*"
    r"(?P<unit>triệu\s*(?:đồng)?|trieu\s*(?:dong)?|nghìn|nghin|"
    r"ngàn|ngan|vnd|vnđ|đồng|dong|tr|k)"
    r"(?P<tail>\d{1,3})?",
    re.IGNORECASE,
)
RENT_LABEL_RE = re.compile(
    r"\b(?:giá thuê|gia thue|tiền thuê|tien thue|giá phòng|gia phong|"
    r"tiền phòng|tien phong|cho thuê|cho thue|thuê phòng|thue phong|"
    r"thuê căn|thue can|rent|rental price|monthly rent)\b"
    r"|\bgiá\s*[:：]|\bprice\s*[:：]",
    re.IGNORECASE,
)
ROOM_SCOPE_MISMATCH_RE = re.compile(
    r"\b(?:nhà\s+riêng|nha\s+rieng|nhà\s+nguyên\s+căn|"
    r"nha\s+nguyen\s+can|căn\s+hộ|can\s+ho|chung\s+cư|"
    r"chung\s+cu|căn\s+hộ\s+dịch\s+vụ|can\s+ho\s+dich\s+vu)\b"
    r"|\b(?:[2-9]\s*n\s*[1-9]\s*k|[2-9]\s*(?:pn|phòng\s+ngủ|phong\s+ngu|ngủ|ngu))\b",
    re.IGNORECASE,
)
WHOLE_BUILDING_RE = re.compile(
    r"\b(?:nguyên\s+căn|nguyen\s+can|nguyên\s+tòa|nguyen\s+toa|"
    r"cả\s+tòa|ca\s+toa|cho\s+thuê\s+thầu|cho\s+thue\s+thau|"
    r"thuê\s+thầu|thue\s+thau|toàn\s+bộ\s+tòa|toan\s+bo\s+toa)\b",
    re.IGNORECASE,
)
MINI_PRICE_MISMATCH_RE = re.compile(
    r"\b(?:\d+(?:[.,]\d+)?\s*(?:tr|triệu|trieu|k|nghìn|nghin|ngàn|ngan)"
    r"(?:\d{1,3})?)\s*/?\s*(?:phòng|phong|tháng|thang)\b",
    re.IGNORECASE,
)



def clean(value: Any) -> str:
    if value is None:
        return ""
    try:
        if pd.isna(value):
            return ""
    except (TypeError, ValueError):
        pass
    return str(value).strip()


def normalize_text(value: Any) -> str:
    text = clean(value).lower().replace(" ", " ")
    return re.sub(r"\s+", " ", text).strip()


def source_basename(value: Any) -> str:
    raw = clean(value).replace("\\", "/")
    return Path(raw).name.lower() if raw else ""


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def normalize_url(value: Any) -> str:
    raw = clean(value)
    if not raw:
        return ""
    try:
        parsed = urlsplit(raw if "://" in raw else f"https://{raw}")
        host = parsed.netloc.lower().removeprefix("www.")
        path = parsed.path.rstrip("/")
        if not host or not path or path == "/index.html":
            return ""
        return urlunsplit((parsed.scheme.lower(), host, path, "", ""))
    except ValueError:
        return ""


def numeric_value(value: Any) -> float:
    if value is None:
        return np.nan
    try:
        if pd.isna(value):
            return np.nan
    except (TypeError, ValueError):
        pass
    if isinstance(value, (int, float, np.integer, np.floating)):
        result = float(value)
        return result if np.isfinite(result) else np.nan
    raw = clean(value).replace(" ", "")
    if not raw:
        return np.nan
    if re.fullmatch(r"\d{1,3}(?:[.,]\d{3})+", raw):
        raw = raw.replace(".", "").replace(",", "")
    else:
        raw = raw.replace(",", ".")
    try:
        result = float(raw)
        return result if np.isfinite(result) else np.nan
    except ValueError:
        return np.nan


def parse_bool(value: Any) -> bool | None:
    if isinstance(value, (bool, np.bool_)):
        return bool(value)
    if value is None:
        return None
    try:
        if pd.isna(value):
            return None
    except (TypeError, ValueError):
        pass
    if isinstance(value, (int, float, np.integer, np.floating)):
        if value == 1:
            return True
        if value == 0:
            return False
        return None
    normalized = normalize_text(value)
    if normalized in {"true", "1", "yes", "y", "đúng", "co", "có", "x"}:
        return True
    if normalized in {"false", "0", "no", "n", "sai", "khong", "không"}:
        return False
    return None


def add_reason(reasons: list[str], reason: str) -> None:
    if reason and reason not in reasons:
        reasons.append(reason)


def amount_matches(text: str) -> list[re.Match[str]]:
    matches = list(MONTHLY_AMOUNT_RE.finditer(text))
    matches.extend(RANGE_MONTHLY_AMOUNT_RE.finditer(text))
    return sorted(matches, key=lambda match: (match.start(), -match.end()))


def parse_text_money(match: re.Match[str]) -> float:
    number_text = match.group("number").replace(" ", "")
    if re.fullmatch(r"\d{1,3}(?:[.,]\d{3})+", number_text):
        number = float(number_text.replace(".", "").replace(",", ""))
    else:
        number = float(number_text.replace(",", "."))

    unit = re.sub(r"\s+", "", match.group("unit").lower())
    tail = match.group("tail") or ""
    if tail and unit in {"tr", "trieu", "triệu", "triệuđồng", "trieudong"}:
        number += int(tail) / (10 ** len(tail))

    if unit in {"tr", "trieu", "triệu", "triệuđồng", "trieudong"}:
        return number * 1_000_000
    if unit in {"k", "nghin", "nghìn", "ngan", "ngàn"}:
        return number * 1_000
    return number


def explicit_rent_amounts(value: Any) -> list[float]:
    """Extract rent-labelled amounts from title/description text.

    Utility and deposit amounts are excluded. Compact Vietnamese forms such
    as ``2tr8`` and ``3tr7`` are supported because they occur in listings.
    """
    text = normalize_text(value)
    if not text:
        return []

    amounts: list[float] = []
    clauses = re.split(r"[\n;|.!?]+", text)
    for clause in clauses:
        for amount_match in TEXT_MONEY_RE.finditer(clause):
            prefix = clause[max(0, amount_match.start() - 80):amount_match.start()]
            labels: list[tuple[str, int]] = []
            for label in RENT_LABEL_RE.finditer(prefix):
                labels.append(("rent", amount_match.start() - (max(0, amount_match.start() - 80) + label.end())))
            for label in UTILITY_RE.finditer(prefix):
                labels.append(("utility", amount_match.start() - (max(0, amount_match.start() - 80) + label.end())))
            for label in DEPOSIT_RE.finditer(prefix):
                labels.append(("deposit", amount_match.start() - (max(0, amount_match.start() - 80) + label.end())))
            if not labels:
                continue
            nearest = min(labels, key=lambda item: item[1])[0]
            if nearest != "rent":
                continue
            parsed = parse_text_money(amount_match)
            if np.isfinite(parsed) and parsed > 0:
                amounts.append(parsed)
    return amounts


def has_price_conflict_with_rent_text(row: pd.Series) -> bool:
    """Detect a severe mismatch between extracted exact price and rent text."""
    if row.get("price_is_range") is not False:
        return False
    target = numeric_value(row.get("price_min_vnd"))
    if not np.isfinite(target) or target <= 0:
        return False

    text = " ".join(
        clean(row.get(column))
        for column in (
            "title_observed",
            "source_col__Thông tin mô tả",
            "source_col__Thông số và chi phí",
        )
    )
    candidates = explicit_rent_amounts(text)
    if not candidates:
        return False

    tolerance = max(300_000.0, target * 0.08)
    if any(abs(candidate - target) <= tolerance for candidate in candidates):
        return False

    return any(
        max(target / candidate, candidate / target) >= 1.5
        for candidate in candidates
        if candidate > 0
    )


def segment_scope_reasons(row: pd.Series) -> list[str]:
    segment = clean(row.get("property_type"))
    text = normalize_text(" ".join(
        clean(row.get(column))
        for column in (
            "title_observed",
            "source_col__Thông tin mô tả",
            "source_col__Thông số và chi phí",
        )
    ))
    reasons: list[str] = []
    if segment == "room" and ROOM_SCOPE_MISMATCH_RE.search(text):
        add_reason(reasons, "segment_scope_mismatch")
    if segment == "mini_apartment" and (
        WHOLE_BUILDING_RE.search(text)
        or ("pass phòng" in text and MINI_PRICE_MISMATCH_RE.search(text))
    ):
        add_reason(reasons, "whole_building_listing")
    return reasons


def has_monthly_price_field_evidence(value: Any) -> bool:
    """Verify monthly evidence in the dedicated listing-price field.

    Bare ``3 triệu/tháng`` is valid in this field because the column itself
    is the advertised price. A nearby utility/deposit label wins only when it
    is closer to the amount than a rent label.
    """
    text = normalize_text(value)
    if not text:
        return False
    clauses = re.split(r"[\n;|.!?]+|\+", text)
    for clause in clauses:
        for amount in amount_matches(clause):
            prefix = clause[max(0, amount.start() - 60):amount.start()]
            rent_distance = min(
                [amount.start() - match.end() for match in RENT_ANCHOR_RE.finditer(prefix)]
                or [10_000]
            )
            utility_distance = min(
                [amount.start() - match.end() for match in UTILITY_RE.finditer(prefix)]
                or [10_000]
            )
            deposit_distance = min(
                [amount.start() - match.end() for match in DEPOSIT_RE.finditer(prefix)]
                or [10_000]
            )
            if utility_distance <= 45 and utility_distance < rent_distance:
                continue
            if deposit_distance <= 45 and deposit_distance < rent_distance:
                continue
            return True
    return False


def has_rent_specific_monthly_evidence(value: Any) -> bool:
    """Verify a monthly amount in free text only with a nearby rent label."""
    text = normalize_text(value)
    if not text:
        return False
    clauses = re.split(r"[\n;|.!?]+|,\s*|\+", text)
    for clause in clauses:
        amounts = amount_matches(clause)
        if not amounts:
            continue
        for amount in amounts:
            labels: list[tuple[str, int]] = []
            for match in RENT_ANCHOR_RE.finditer(clause):
                distance = min(
                    abs(amount.start() - match.end()),
                    abs(match.start() - amount.end()),
                )
                if distance <= 60:
                    labels.append(("rent", distance))
            for match in UTILITY_RE.finditer(clause):
                distance = min(
                    abs(amount.start() - match.end()),
                    abs(match.start() - amount.end()),
                )
                if distance <= 45:
                    labels.append(("utility", distance))
            if labels and min(labels, key=lambda item: item[1])[0] == "rent":
                return True
    return False


def has_verified_monthly_rent(row: pd.Series) -> bool:
    if has_monthly_price_field_evidence(row.get("source_col__Giá niêm yết")):
        return True
    for column in (
        "title_observed", "source_col__Thông tin mô tả",
        "source_col__Thông số và chi phí",
    ):
        if has_rent_specific_monthly_evidence(row.get(column)):
            return True
    return False


def price_semantics(row: pd.Series) -> list[str]:
    price_text = normalize_text(row.get("source_col__Giá niêm yết"))
    title_text = normalize_text(row.get("title_observed"))
    reasons: list[str] = []

    # If the price field and body disagree materially, body evidence is
    # authoritative for compact listings such as ``37 triệu`` vs ``3tr7``.
    if has_price_conflict_with_rent_text(row):
        add_reason(reasons, "price_conflict_with_rent_text")

    if FROM_PRICE_RE.search(price_text):
        add_reason(reasons, "from_price")
    if PER_PERSON_RE.search(price_text):
        add_reason(reasons, "price_per_person")
    if PER_BED_RE.search(price_text):
        add_reason(reasons, "price_per_bed_or_spot")
    if NON_MONTHLY_RE.search(price_text):
        add_reason(reasons, "non_monthly_price")

    title_has_price_context = bool(
        re.search(r"\d", title_text)
        and re.search(r"\b(?:giá|gia|thuê|thue|rent|price)\b", title_text)
    )
    if title_has_price_context:
        if FROM_PRICE_RE.search(title_text):
            add_reason(reasons, "from_price")
        if PER_PERSON_RE.search(title_text):
            add_reason(reasons, "price_per_person")
        if PER_BED_RE.search(title_text):
            add_reason(reasons, "price_per_bed_or_spot")
        if NON_MONTHLY_RE.search(title_text):
            add_reason(reasons, "non_monthly_price")

    if SALE_RE.search(price_text + " " + title_text):
        add_reason(reasons, "sale_price")
    if DEPOSIT_RE.search(price_text) and not has_monthly_price_field_evidence(price_text):
        add_reason(reasons, "deposit_price")
    return reasons


def range_is_verified_monthly(row: pd.Series) -> bool:
    return has_verified_monthly_rent(row) and not price_semantics(row)


def feature_stats(frame: pd.DataFrame, features: list[str]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for feature in features:
        series = frame[feature]
        result[feature] = {
            "missing_rate": float(series.isna().mean()),
            "zero_rate": float((series == 0).mean())
            if pd.api.types.is_numeric_dtype(series) else None,
            "unique_values": int(series.nunique(dropna=True)),
            "dtype": str(series.dtype),
            "near_constant": bool(series.nunique(dropna=True) <= 1),
        }
    return result


def ensure_output_is_safe() -> None:
    source = SRC.resolve()
    output = OUT.resolve()
    extracted = (ROOT / "extracted_v6").resolve()
    if output == source or output.is_relative_to(extracted):
        raise RuntimeError("Output directory must be outside extracted_v6.")


def main() -> None:
    ensure_output_is_safe()
    if not SRC.exists():
        raise FileNotFoundError(f"Extracted input not found: {SRC}")

    source_sha256 = sha256_file(SRC)
    data = pd.read_csv(SRC, encoding="utf-8-sig", low_memory=False).reset_index(drop=True)
    if data.empty:
        raise RuntimeError("Extracted input is empty.")

    missing_columns = sorted(REQUIRED_COLUMNS - set(data.columns))
    if missing_columns:
        raise RuntimeError(f"Extracted input missing required columns: {missing_columns}")

    OUT.mkdir(parents=True, exist_ok=True)
    data["source_file_key"] = data["research_source_file"].map(source_basename)
    data["property_type"] = data["source_file_key"].map(SOURCE_TYPES)

    for column in STRUCTURE:
        source_column = "area_min_m2" if column == "area_m2" else column
        data[column] = data[source_column].map(numeric_value)
    data["price_min_vnd"] = data["price_min_vnd"].map(numeric_value)
    data["price_max_vnd"] = data["price_max_vnd"].map(numeric_value)
    data["price_is_range"] = data["price_is_range"].map(parse_bool)
    data["source_url_normalized"] = data["source_url_observed"].map(normalize_url)
    data["listing_id_key"] = list(zip(
        data["source_file_key"], data["listing_id_observed"].map(clean),
    ))
    data["price_range_verified"] = False
    data["monthly_total_rent_vnd"] = np.nan
    data["price_target_method"] = ""
    data["clean_reason"] = ""
    data["url_duplicate_warning"] = False
    reasons_by_position: list[list[str]] = [[] for _ in range(len(data))]

    for position, (_, row) in enumerate(data.iterrows()):
        reasons = reasons_by_position[position]
        for reason in price_semantics(row):
            add_reason(reasons, reason)
        for reason in segment_scope_reasons(row):
            add_reason(reasons, reason)
        if has_price_conflict_with_rent_text(row):
            add_reason(reasons, "price_conflict_with_rent_text")
        if row["source_file_key"] not in SOURCE_TYPES:
            add_reason(reasons, "unknown_property_type")

        range_flag = row["price_is_range"]
        if range_flag is None:
            add_reason(reasons, "invalid_price_range_flag")
        elif range_flag is True:
            if not range_is_verified_monthly(row):
                add_reason(reasons, "unverified_monthly_price_range")
            minimum = row["price_min_vnd"]
            maximum = row["price_max_vnd"]
            if pd.isna(minimum) or pd.isna(maximum):
                add_reason(reasons, "invalid_price_range")
            elif minimum <= 0 or maximum < minimum:
                add_reason(reasons, "invalid_price_range_bounds")
            elif minimum < MIN_RENT:
                add_reason(reasons, "price_range_min_below_1500000")
            elif maximum / minimum > MAX_RANGE_RATIO:
                add_reason(reasons, "wide_price_range")
            else:
                data.at[row.name, "price_range_verified"] = True
                data.at[row.name, "monthly_total_rent_vnd"] = (minimum + maximum) / 2
                data.at[row.name, "price_target_method"] = "interval_midpoint"
        else:
            minimum = row["price_min_vnd"]
            maximum = row["price_max_vnd"]
            if pd.isna(minimum) or minimum <= 0:
                add_reason(reasons, "invalid_exact_price")
            elif pd.notna(maximum) and not np.isclose(minimum, maximum, rtol=0, atol=1):
                add_reason(reasons, "inconsistent_exact_price_bounds")
            else:
                data.at[row.name, "monthly_total_rent_vnd"] = minimum
                data.at[row.name, "price_target_method"] = "exact_monthly"

        # Exact prices are already normalized by extracted_v6. Treat the
        # dedicated advertised-price field as monthly rent evidence when the
        # exact numeric target is valid and no disqualifying price semantics
        # were detected. Ranges remain strict because their midpoint is
        # inferred from two bounds and needs explicit monthly evidence.
        exact_price_is_eligible = (
            range_flag is False
            and pd.notna(data.at[row.name, "monthly_total_rent_vnd"])
            and not price_semantics(row)
            and bool(clean(row.get("source_col__Giá niêm yết")))
        )
        if range_flag is True:
            if not has_verified_monthly_rent(row):
                add_reason(reasons, "unverified_monthly_rent")
        elif not exact_price_is_eligible:
            if not has_verified_monthly_rent(row):
                add_reason(reasons, "unverified_monthly_rent")

        target = data.at[row.name, "monthly_total_rent_vnd"]
        if pd.isna(target):
            add_reason(reasons, "missing_price")
        elif target < MIN_RENT:
            add_reason(reasons, "price_below_1500000")
        if pd.isna(row["area_m2"]) or row["area_m2"] <= 0:
            add_reason(reasons, "missing_or_invalid_area")
        if not clean(row["record_hash"]):
            add_reason(reasons, "missing_identity")
        for feature in UTILITY_FEATURES:
            value = parse_bool(row[feature])
            if value is None:
                add_reason(reasons, f"invalid_utility_{feature}")
            else:
                data.at[row.name, feature] = int(value)

    seen_hashes: set[str] = set()
    seen_ids: set[tuple[str, str]] = set()
    seen_urls: set[str] = set()
    for position, (_, row) in enumerate(data.iterrows()):
        reasons = reasons_by_position[position]
        record_hash = clean(row["record_hash"])
        listing_key = row["listing_id_key"]
        url = clean(row["source_url_normalized"])
        if record_hash and record_hash in seen_hashes:
            add_reason(reasons, "duplicate_record_hash")
        if listing_key[1] and listing_key in seen_ids:
            add_reason(reasons, "duplicate_listing_id_within_source")
        if url and url in seen_urls:
            data.at[row.name, "url_duplicate_warning"] = True
        if record_hash:
            seen_hashes.add(record_hash)
        if listing_key[1]:
            seen_ids.add(listing_key)
        if url:
            seen_urls.add(url)

    data["clean_reason"] = ["|".join(reasons) for reasons in reasons_by_position]
    quarantine = data[data["clean_reason"].ne("")].copy()
    clean_data = data[data["clean_reason"].eq("")].copy()
    if len(clean_data) + len(quarantine) != len(data):
        raise RuntimeError("Partition validation failed: clean + quarantine != source")

    clean_hash_duplicates = int(clean_data["record_hash"].duplicated().sum())
    nonempty_id_mask = clean_data["listing_id_key"].map(lambda key: bool(key[1]))
    clean_id_duplicates = int(clean_data.loc[nonempty_id_mask, "listing_id_key"].duplicated(keep=False).sum())
    clean_target_invalid = int((clean_data["monthly_total_rent_vnd"].isna() | (clean_data["monthly_total_rent_vnd"] < MIN_RENT)).sum())
    if clean_hash_duplicates or clean_id_duplicates or clean_target_invalid:
        raise RuntimeError(
            "Final clean validation failed: "
            f"hash_duplicates={clean_hash_duplicates}, id_duplicates={clean_id_duplicates}, target_invalid={clean_target_invalid}"
        )

    for segment in SEGMENT_FEATURES:
        subset = clean_data[clean_data["property_type"].eq(segment)]
        if subset["record_hash"].duplicated().any():
            raise RuntimeError(f"{segment}: duplicate record_hash detected")
        segment_ids = subset["listing_id_key"].map(lambda key: bool(key[1]))
        if subset.loc[segment_ids, "listing_id_key"].duplicated().any():
            raise RuntimeError(f"{segment}: duplicate listing ID detected")
        if subset["monthly_total_rent_vnd"].isna().any() or (subset["monthly_total_rent_vnd"] < MIN_RENT).any():
            raise RuntimeError(f"{segment}: invalid target detected")

    reason_counts: dict[str, int] = {}
    for value in data["clean_reason"]:
        for reason in filter(None, str(value).split("|")):
            reason_counts[reason] = reason_counts.get(reason, 0) + 1

    stats: list[dict[str, Any]] = []
    feature_dictionary: dict[str, Any] = {
        "target": "monthly_total_rent_vnd",
        "target_unit": "VND/month/property",
        "minimum_rent_vnd": MIN_RENT,
        "range_policy": {"maximum_ratio": MAX_RANGE_RATIO, "target": "interval_midpoint"},
        "utility_convention": "1 means evidence found; 0 means not detected, not proof of absence.",
        "segments": {},
    }

    for segment, configured_features in SEGMENT_FEATURES.items():
        features = list(dict.fromkeys(configured_features))
        subset = clean_data[clean_data["property_type"].eq(segment)].copy()
        output_columns = MODEL_COLUMNS_BY_SEGMENT[segment]
        missing_output = sorted(set(output_columns) - set(subset.columns))
        if missing_output:
            raise RuntimeError(f"{segment} missing output columns: {missing_output}")
        stats.append({
            "segment": segment,
            "rows_before": int(data["property_type"].eq(segment).sum()),
            "rows_clean": int(len(subset)),
            "quarantine": int(quarantine["property_type"].eq(segment).sum()),
            "min_target_vnd": float(subset["monthly_total_rent_vnd"].min()) if len(subset) else None,
            "max_target_vnd": float(subset["monthly_total_rent_vnd"].max()) if len(subset) else None,
            "range_midpoint_rows": int(subset["price_target_method"].eq("interval_midpoint").sum()),
            "feature_count": len(features),
        })
        feature_dictionary["segments"][segment] = {
            "features": features,
            "identity_columns": IDENTITY_COLUMNS,
            "excluded_from_model": ["raw text", "title", "description", "source metadata"],
            "stats": feature_stats(subset, features),
        }

    quarantine.to_csv(OUT / "quarantine.csv", index=False, encoding="utf-8-sig")
    for segment in SEGMENT_FEATURES:
        subset = clean_data[clean_data["property_type"].eq(segment)]
        subset[MODEL_COLUMNS_BY_SEGMENT[segment]].to_csv(
            OUT / f"{segment}_dataset.csv", index=False, encoding="utf-8-sig"
        )

    report = {
        "source": str(SRC),
        "source_sha256": source_sha256,
        "source_rows": int(len(data)),
        "clean_rows": int(len(clean_data)),
        "quarantine_rows": int(len(quarantine)),
        "minimum_rent_vnd": MIN_RENT,
        "quarantine_reasons": reason_counts,
        "partition_total_check": len(clean_data) + len(quarantine) == len(data),
        "clean_hash_duplicates": clean_hash_duplicates,
        "clean_id_duplicates": clean_id_duplicates,
        "clean_target_invalid": clean_target_invalid,
        "url_duplicate_warnings": int(data["url_duplicate_warning"].sum()),
        "segments": stats,
        "feature_dictionary": "feature_dictionary.json",
        "training_performed": False,
        "trusted_v6_changed": False,
        "source_extracted_changed": False,
        "final_holdout_used": False,
    }
    (OUT / "feature_dictionary.json").write_text(
        json.dumps(feature_dictionary, ensure_ascii=False, indent=2, default=str),
        encoding="utf-8",
    )
    (OUT / "quality_report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2, default=str),
        encoding="utf-8",
    )
    if sha256_file(SRC) != source_sha256:
        raise RuntimeError("Source file changed during dataset build.")
    print(json.dumps(report, ensure_ascii=False, indent=2, default=str))


if __name__ == "__main__":
    main()
