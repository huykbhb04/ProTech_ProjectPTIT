"""
Xác minh và làm giàu các bản ghi chotot.com đang bị thiếu tiêu đề (NaN) và toàn bộ tiện nghi = 0
thông qua API công khai của Chotot (gateway.chotot.com).
Chỉ cập nhật những bản ghi xác minh được (HTTP 200 có subject/body thật).
"""

import re
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import pandas as pd
import requests

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

sys.path.insert(0, str(Path(__file__).resolve().parent))
from crawl_v5_complete import RAW_V5_PATH, extract_features_rich, extract_ward

AMENITY_COLS = [
    "has_ac", "has_water_heater", "has_parking", "has_wifi",
    "has_elevator", "has_balcony", "has_private_bathroom",
    "has_fingerprint", "has_loft", "free_hours",
    "has_washing_machine", "has_fridge",
]


def fetch_chotot_ad(idx: int, source_url: str):
    m = re.search(r"/(\d+)\.htm", str(source_url))
    if not m:
        return idx, None
    ad_id = m.group(1)
    url = f"https://gateway.chotot.com/v1/public/ad-listing/{ad_id}"
    try:
        r = requests.get(url, timeout=8, headers={"User-Agent": "Mozilla/5.0"})
        if r.status_code != 200:
            return idx, None
        ad = r.json().get("ad")
        if not isinstance(ad, dict):
            return idx, None
        subj = str(ad.get("subject") or "").strip()
        body = str(ad.get("body") or "").strip()
        if not subj and not body:
            return idx, None
        return idx, {
            "subject": subj,
            "body": body,
            "ward_name": str(ad.get("ward_name") or "").strip(),
            "street_name": str(ad.get("street_name") or "").strip(),
            "furnishing": str(ad.get("furnishing_sell") or ad.get("furnishing_rent") or "").strip(),
        }
    except Exception:
        return idx, None


def main():
    df = pd.read_csv(RAW_V5_PATH)
    is_chotot = df["source"].astype(str).str.contains("chotot", case=False, na=False)
    missing_title = df["raw_title"].isna() | (df["raw_title"].astype(str).str.strip() == "")
    amen_zero = df[AMENITY_COLS].fillna(0).sum(axis=1) == 0
    targets = df[is_chotot & (missing_title | amen_zero)]

    print(f"[Chotot Enrich] Tìm thấy {len(targets)} bản ghi chotot thiếu thông tin cần xác minh...", flush=True)
    if len(targets) == 0:
        return

    updated = 0
    with ThreadPoolExecutor(max_workers=12) as ex:
        futs = [ex.submit(fetch_chotot_ad, idx, row["source_url"]) for idx, row in targets.iterrows()]
        for i, fut in enumerate(as_completed(futs), 1):
            idx, info = fut.result()
            if info:
                feat = extract_features_rich(
                    info["subject"], info["body"], f"{info['ward_name']} {info['street_name']} {info['furnishing']}"
                )
                for col in AMENITY_COLS:
                    df.at[idx, col] = feat[col]
                if feat["furniture_level"]:
                    df.at[idx, "furniture_level"] = feat["furniture_level"]
                if feat["floor"] is not None:
                    df.at[idx, "floor"] = feat["floor"]
                if feat["total_floors"] is not None:
                    df.at[idx, "total_floors"] = feat["total_floors"]
                if info["subject"]:
                    df.at[idx, "raw_title"] = info["subject"][:160]
                if info["ward_name"] and (pd.isna(df.at[idx, "ward"]) or "trung tâm" in str(df.at[idx, "ward"]).lower()):
                    df.at[idx, "ward"] = info["ward_name"]
                updated += 1
            if i % 100 == 0 or i == len(targets):
                print(f"  -> Đã kiểm tra {i}/{len(targets)} | Xác minh & cập nhật: {updated}", flush=True)

    df.to_csv(RAW_V5_PATH, index=False, encoding="utf-8")
    print(f"[+] Hoàn tất: Đã xác minh & làm giàu {updated}/{len(targets)} bản ghi chotot vào {RAW_V5_PATH.name}", flush=True)


if __name__ == "__main__":
    main()
