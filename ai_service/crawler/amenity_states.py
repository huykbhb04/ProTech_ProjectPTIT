"""Dependency-free tri-state amenity extraction shared by crawler/tests."""
from __future__ import annotations

import re
from typing import Any, Dict


def tri_state(text: str, pattern: str) -> Dict[str, Any]:
    text = str(text or "").lower()
    positive = re.compile(pattern, re.I)
    negative = re.compile(
        r"(?:không\s*có|không|chưa\s*có|thiếu)\s+"
        r"(?:[\wÀ-ỹ]+\s+){0,2}" + pattern,
        re.I,
    )
    neg = negative.search(text)
    pos = None
    negation_prefix = re.compile(
        r"(?:không\s*có|không|chưa\s*có|thiếu)\s+"
        r"(?:[\wÀ-ỹ]+\s+){0,2}$",
        re.I,
    )
    for candidate in positive.finditer(text):
        prefix = text[max(0, candidate.start() - 32):candidate.start()]
        if not negation_prefix.search(prefix):
            pos = candidate
            break
    if neg and (not pos or neg.start() <= pos.start()):
        return {"state": "negative", "evidence": neg.group(0)[:100]}
    if pos:
        return {"state": "positive", "evidence": pos.group(0)[:100]}
    return {"state": "not_mentioned", "evidence": None}


AMENITY_PATTERNS = {
    "has_ac": r"(?:điều\s*hòa|máy\s*lạnh|dieu\s*hoa|may\s*lanh|\bac\b)",
    "has_water_heater": r"(?:nóng\s*lạnh|bình\s*nóng\s*lạnh|máy\s*nước\s*nóng)",
    "has_parking": r"(?:để\s*xe|gửi\s*xe|chỗ\s*để\s*xe|bãi\s*xe|hầm\s*xe|bãi\s*đỗ\s*xe)",
    "has_wifi": r"(?:wifi|internet|mạng|cáp\s*quang)",
    "has_elevator": r"(?:thang\s*máy|elevator)",
    "has_balcony": r"(?:ban\s*công|lô\s*gia|logia|balcony)",
    "has_private_bathroom": r"(?:wc\s*riêng|vệ\s*sinh\s*riêng|toilet\s*riêng|khép\s*kín)",
    "has_fingerprint": r"(?:vân\s*tay|khóa\s*từ|thẻ\s*từ|smart\s*lock)",
    "has_loft": r"(?:gác\s*xép|gác\s*lửng|gác\s*đúc|mezzanine)",
    "free_hours": r"(?:giờ\s*giấc\s*tự\s*do|không\s*chung\s*chủ|24/24)",
    "has_washing_machine": r"(?:máy\s*giặt|máy\s*sấy)",
    "has_fridge": r"(?:tủ\s*lạnh)",
}


def extract_amenity_states(text: str) -> Dict[str, Dict[str, Any]]:
    return {name: tri_state(text, pattern) for name, pattern in AMENITY_PATTERNS.items()}


def numeric_projection(states: Dict[str, Dict[str, Any]]) -> Dict[str, int | None]:
    return {name: 1 if fact["state"] == "positive" else 0 if fact["state"] == "negative" else None
            for name, fact in states.items()}
