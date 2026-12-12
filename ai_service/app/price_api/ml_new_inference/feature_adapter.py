"""Input normalization for ML-new CatBoost inference.

The ML-new datasets intentionally contain evidence features rather than a full
production schema. This adapter keeps that distinction explicit:

* explicit utility values from the caller win;
* otherwise text evidence may set a utility to 1;
* absent utility evidence becomes 0, matching the training convention;
* numeric values stay NaN when not supplied;
* categorical values use the model's explicit missing token.

The adapter never fabricates bedrooms, bathrooms, floor, total floors, or
location values. It is deliberately separate from the V6 feature builder.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Any, Mapping

import numpy as np
import pandas as pd

MISSING_CATEGORY = "__MISSING__"

UTILITY_PATTERNS: dict[str, tuple[str, ...]] = {
    "has_ac": (r"\bđiều\s*h[oò]a\b", r"\bmay\s*lanh\b", r"\bair\s*condition(?:er|ing)\b"),
    "has_water_heater": (r"bình\s*n[oó]ng\s*lạnh", r"n[oó]ng\s*lạnh", r"water\s*heater"),
    "has_parking": (r"chỗ\s*để\s*xe", r"để\s*xe", r"bãi\s*xe", r"parking"),
    "has_wifi": (r"\bwi\s*[- ]?fi\b", r"internet", r"mạng\s*wifi"),
    "has_private_bathroom": (r"khép\s*kín", r"wc\s*riêng", r"vệ\s*sinh\s*riêng"),
    "has_loft": (r"gác\s*x[ée]p", r"gác\s*lửng", r"gác\s*đúc", r"mezzanine"),
    "free_hours": (r"giờ\s*giấc\s*tự\s*do", r"không\s*chung\s*chủ", r"24\s*/\s*24"),
    "has_washing_machine": (r"máy\s*giặt", r"washing\s*machine"),
    "has_fridge": (r"tủ\s*lạnh", r"fridge", r"refrigerator"),
    "has_security": (r"bảo\s*vệ", r"an\s*ninh", r"camera", r"security"),
    "has_elevator": (r"thang\s*máy", r"elevator", r"lift"),
    "has_balcony": (r"ban\s*công", r"lô\s*gia", r"balcony"),
    "has_fingerprint": (r"vân\s*tay", r"thẻ\s*từ", r"fingerprint"),
    "has_private_kitchen": (r"bếp\s*riêng", r"khu\s*bếp\s*riêng", r"private\s*kitchen"),
    "has_pccc": (r"pccc", r"phòng\s*cháy", r"chữa\s*cháy", r"fire\s*safety"),
    "has_wardrobe": (r"tủ\s*quần\s*áo", r"tủ\s*đồ", r"wardrobe", r"closet"),
    "has_induction_stove": (r"bếp\s*từ", r"bếp\s*điện", r"induction\s*stove"),
    "has_hood": (r"máy\s*hút\s*mùi", r"hút\s*mùi", r"range\s*hood"),
}

NEGATION_RE = re.compile(
    r"(?:không|ko|k[oô]ng|chưa|thiếu|not|without)\s+(?:có\s+)?",
    flags=re.IGNORECASE,
)


def _text(value: Any) -> str:
    if value is None:
        return ""
    return unicodedata.normalize("NFC", str(value)).strip()


def _is_missing(value: Any) -> bool:
    if value is None:
        return True
    if isinstance(value, str) and not value.strip():
        return True
    try:
        return bool(pd.isna(value))
    except (TypeError, ValueError):
        return False


def _explicit_binary(value: Any) -> int | None:
    if _is_missing(value):
        return None
    if isinstance(value, bool):
        return int(value)
    if isinstance(value, str):
        clean = value.strip().lower()
        if clean in {"1", "true", "yes", "co", "có"}:
            return 1
        if clean in {"0", "false", "no", "khong", "không"}:
            return 0
    try:
        number = int(value)
    except (TypeError, ValueError):
        return None
    return number if number in (0, 1) else None


def _positive_evidence(text: str, patterns: tuple[str, ...]) -> bool:
    for pattern in patterns:
        for match in re.finditer(pattern, text, flags=re.IGNORECASE):
            prefix = text[max(0, match.start() - 25):match.start()]
            if not NEGATION_RE.search(prefix):
                return True
    return False


def extract_text_signals(title: Any = "", description: Any = "") -> dict[str, int]:
    """Extract conservative binary evidence from listing text."""
    combined = f"{_text(title)} {_text(description)}"
    return {
        name: int(_positive_evidence(combined, patterns))
        for name, patterns in UTILITY_PATTERNS.items()
    }


def _segment_name(room_type: Any) -> str:
    value = _text(room_type).lower()
    aliases = {
        "phòng trọ": "room",
        "phong tro": "room",
        "room": "room",
        "căn hộ mini": "mini_apartment",
        "can ho mini": "mini_apartment",
        "chung cư mini": "mini_apartment",
        "chung cu mini": "mini_apartment",
        "mini apartment": "mini_apartment",
        "căn hộ chung cư": "apartment",
        "can ho chung cu": "apartment",
        "chung cư": "apartment",
        "căn hộ": "apartment",
        "apartment": "apartment",
        "nhà nguyên căn": "house",
        "nha nguyen can": "house",
        "nhà riêng": "house",
        "house": "house",
    }
    try:
        return aliases[value]
    except KeyError as exc:
        raise ValueError(f"Unsupported ML-new room_type: {room_type!r}") from exc


class MLNewFeatureAdapter:
    """Convert the API payload into the exact ML-new model feature schema."""

    def __init__(self, metadata: Mapping[str, Any]) -> None:
        self.metadata = metadata
        self.columns = list(metadata["feature_columns"])
        self.categorical = set(metadata.get("categorical_features", []))
        self.segment = str(metadata["segment"])

    def build(self, payload: Mapping[str, Any]) -> tuple[pd.DataFrame, dict[str, Any]]:
        text_signals = extract_text_signals(payload.get("title"), payload.get("description"))
        values: dict[str, Any] = {}
        sources: dict[str, str] = {}
        aliases = {
            "district_observed": "district",
            "ward_observed": "ward",
            "bedrooms_extracted": "bedrooms",
            "bathrooms_extracted": "bathrooms",
            "floor_extracted": "floor",
            "total_floors_extracted": "total_floors",
            "unit_layout_type_research": "unit_layout_type_research",
        }
        for column in self.columns:
            if column in self.categorical:
                raw = payload.get(column)
                if column in aliases:
                    raw = payload.get(aliases[column], raw)
                if column == "unit_layout_type_research" and _is_missing(raw):
                    raw = payload.get("layout_type", raw)
                if _is_missing(raw):
                    values[column] = MISSING_CATEGORY
                    sources[column] = "missing"
                else:
                    values[column] = _text(raw)
                    sources[column] = "explicit"
                continue

            raw = payload.get(column)
            source = "explicit"
            utility_name = column
            if column in aliases:
                raw = payload.get(aliases[column], raw)
            if _is_missing(raw) and utility_name in text_signals:
                raw = text_signals[utility_name]
                source = "description_evidence" if raw else "default_no_evidence"
            if _is_missing(raw):
                values[column] = np.nan
                sources[column] = source
            else:
                try:
                    values[column] = float(raw)
                    sources[column] = source
                except (TypeError, ValueError):
                    values[column] = np.nan
                    sources[column] = "invalid_as_missing"

        frame = pd.DataFrame([values], columns=self.columns)
        for column in self.columns:
            if column in self.categorical:
                frame[column] = frame[column].fillna(MISSING_CATEGORY).astype(str)
            else:
                frame[column] = pd.to_numeric(frame[column], errors="coerce")

        quality = {
            "segment": self.segment,
            "feature_sources": sources,
            "text_evidence_features": sorted(name for name, value in text_signals.items() if value),
            "missing_numeric": [name for name in self.columns if name not in self.categorical and pd.isna(frame.iloc[0][name])],
            "missing_categorical": [name for name in self.columns if name in self.categorical and frame.iloc[0][name] == MISSING_CATEGORY],
            "utility_policy": "explicit input wins; otherwise positive text evidence is 1; no evidence is 0; negated evidence is 0",
        }
        return frame, quality

    @staticmethod
    def segment_from_payload(payload: Mapping[str, Any]) -> str:
        return _segment_name(payload.get("room_type"))
