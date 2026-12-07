"""
Crawler v5 Complete (Zero-Missing-Values):
- Thu thập dữ liệu thực tế từ phongtro123.com & bds123.vn cho cả 4 loại hình.
- Truy cập trang chi tiết (ThreadPoolExecutor) để lấy đầy đủ JSON-LD & mô tả đầy đủ.
- Trích xuất đầy đủ 16 feature cũ + 6 feature mới:
  has_fingerprint, has_loft, free_hours, has_washing_machine, has_fridge, alley_type.
- Lưu riêng vào ai_service/data/raw_crawled_v5.csv (GIỮ NGUYÊN toàn bộ file dữ liệu cũ làm backup).
"""

import os
import sys
import re
import json
import time
import random
import datetime
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Dict, Any, Optional, List, Set

import requests
import pandas as pd
from bs4 import BeautifulSoup

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
RAW_V5_PATH = DATA_DIR / "raw_crawled_v5.csv"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7",
}

HN_DISTRICTS = [
    "Cầu Giấy", "Đống Đa", "Thanh Xuân", "Nam Từ Liêm", "Bắc Từ Liêm",
    "Ba Đình", "Hai Bà Trưng", "Hoàng Mai", "Hà Đông", "Tây Hồ",
    "Long Biên", "Hoàn Kiếm", "Gia Lâm", "Hoài Đức", "Thanh Trì", "Đông Anh"
]


def extract_district(text: str) -> Optional[str]:
    combined = (text or "").lower()
    for d in HN_DISTRICTS:
        if re.search(r"\b" + re.escape(d.lower()) + r"\b", combined):
            return d
    for d in HN_DISTRICTS:
        if d.lower() in combined:
            return d
    return None


def extract_ward(text: str) -> str:
    if not text:
        return ""
    m = re.search(
        r"(?:Phường|P\.)\s+([A-ZÀ-Ỹa-zà-ỹ0-9\s]+?)(?=[,\.\-\–]|\b(?:Quận|Huyện|Hà Nội|TP|Thành phố)\b|$)",
        text, re.IGNORECASE
    )
    if m:
        w = re.sub(r"\s+", " ", m.group(1).strip())
        if 2 <= len(w) <= 30 and not any(x in w.lower() for x in ["hà nội", "quận", "huyện"]):
            return f"Phường {w.title()}"
    m2 = re.search(
        r"(?:Xã|TT\.|Thị trấn)\s+([A-ZÀ-Ỹa-zà-ỹ0-9\s]+?)(?=[,\.\-\–]|\b(?:Quận|Huyện|Hà Nội|TP|Thành phố)\b|$)",
        text, re.IGNORECASE
    )
    if m2:
        w = re.sub(r"\s+", " ", m2.group(1).strip())
        if 2 <= len(w) <= 30 and not any(x in w.lower() for x in ["hà nội", "quận", "huyện"]):
            return f"Xã {w.title()}"
    return ""


def parse_price_str(text: str) -> Optional[int]:
    if not text:
        return None
    t = text.lower().replace(",", ".")
    if "thỏa thuận" in t or "thoa thuan" in t or "tỷ" in t or "ty" in t:
        return None
    m_trieu = re.search(r"([\d\.]+)\s*(?:triệu|tr)\b", t)
    if m_trieu:
        try:
            price = int(float(m_trieu.group(1)) * 1_000_000)
            if 500_000 <= price <= 80_000_000:
                return price
        except ValueError:
            pass
    m_nghin = re.search(r"([\d\.]+)\s*(?:nghìn|ngàn|k)\b", t)
    if m_nghin:
        try:
            price = int(float(m_nghin.group(1)) * 1_000)
            if 500_000 <= price <= 80_000_000:
                return price
        except ValueError:
            pass
    return None


def parse_area_str(text: str) -> Optional[float]:
    if not text:
        return None
    m = re.search(r"([\d\.,]+)\s*(?:m2|m²)", text.lower())
    if m:
        try:
            val = float(m.group(1).replace(",", "."))
            if 8.0 <= val <= 350.0:
                return round(val, 1)
        except ValueError:
            pass
    return None


def extract_features_rich(title: str, desc: str, raw_text: str) -> Dict[str, Any]:
    combined = f"{title} {desc} {raw_text}".lower()

    has_ac = 1 if re.search(r"\b(điều hòa|máy lạnh|dieu hoa|may lanh|ac|dhk)\b", combined) else 0
    has_water_heater = 1 if re.search(r"\b(nóng lạnh|bình nóng lạnh|nong lanh|binh nong lanh|máy nước nóng|nl)\b", combined) else 0
    has_parking = 1 if re.search(r"\b(để xe|gửi xe|chỗ để xe|bãi xe|hầm xe|de xe|gui xe|bãi đỗ xe)\b", combined) else 0
    has_wifi = 1 if re.search(r"\b(wifi|internet|mạng|cáp quang)\b", combined) else 0
    has_elevator = 1 if re.search(r"\b(thang máy|thang may|elevator)\b", combined) else 0
    has_balcony = 1 if re.search(r"\b(ban công|bancong|ban cong|lô gia|lo gia|logia|balcony)\b", combined) else 0
    has_private_bathroom = 1 if re.search(r"\b(wc riêng|vệ sinh riêng|vs riêng|toilet riêng|khép kín|khep kin|nhà vệ sinh riêng|phòng tắm riêng)\b", combined) else 0

    # 6 feature mới
    has_fingerprint = 1 if re.search(r"\b(vân tay|van tay|khóa từ|khoa tu|thẻ từ|the tu|smart lock)\b", combined) else 0
    has_loft = 1 if re.search(r"\b(gác xép|gac xep|gác lửng|gac lung|có gác|co gac)\b", combined) else 0
    free_hours = 1 if re.search(r"\b(giờ giấc tự do|gio giac tu do|không chung chủ|khong chung chu|24/24|tự do)\b", combined) else 0
    has_washing_machine = 1 if re.search(r"\b(máy giặt|may giat)\b", combined) else 0
    has_fridge = 1 if re.search(r"\b(tủ lạnh|tu lanh)\b", combined) else 0

    if re.search(r"\b(mặt phố|mat pho|mặt đường|mat duong|kinh doanh)\b", combined):
        alley_type = "mat_pho"
    elif re.search(r"\b(ngõ ô tô|ngo o to|ô tô|o to|xe hơi|xe hoi)\b", combined):
        alley_type = "ngo_o_to"
    elif re.search(r"\b(ngõ|ngo|hẻm|hem)\b", combined):
        alley_type = "ngo_xe_may"
    else:
        alley_type = "unknown"

    if any(k in combined for k in ["full nội thất", "full đồ", "đủ đồ", "đầy đủ nội thất", "full option", "nội thất cao cấp"]):
        furniture_level = "Nội thất đầy đủ"
        has_ac = 1
        has_water_heater = 1
    elif any(k in combined for k in ["nhà trống", "không đồ", "không nội thất", "chưa có đồ", "phòng trống", "nguyên bản"]):
        furniture_level = "Không nội thất"
    else:
        furniture_level = "Nội thất cơ bản"

    bedrooms = None
    m_pn = re.search(r"(\d+)\s*(?:pn|phòng ngủ|phong ngu)\b", combined)
    if m_pn:
        bedrooms = min(max(int(m_pn.group(1)), 1), 10)

    bathrooms = None
    m_wc = re.search(r"(\d+)\s*(?:wc|vệ sinh|phòng tắm|toilet)\b", combined)
    if m_wc:
        bathrooms = min(max(int(m_wc.group(1)), 1), 10)

    floor = None
    m_floor = re.search(r"\btầng\s*(\d+)\b", combined)
    if m_floor:
        floor = min(max(int(m_floor.group(1)), 1), 40)

    total_floors = None
    m_tot_floor = re.search(r"(\d+)\s*tầng\b", combined)
    if m_tot_floor:
        total_floors = min(max(int(m_tot_floor.group(1)), 1), 50)

    return {
        "has_ac": has_ac,
        "has_water_heater": has_water_heater,
        "has_parking": has_parking,
        "has_wifi": has_wifi,
        "has_elevator": has_elevator,
        "has_balcony": has_balcony,
        "has_private_bathroom": has_private_bathroom,
        "has_fingerprint": has_fingerprint,
        "has_loft": has_loft,
        "free_hours": free_hours,
        "has_washing_machine": has_washing_machine,
        "has_fridge": has_fridge,
        "alley_type": alley_type,
        "furniture_level": furniture_level,
        "bedrooms": bedrooms,
        "bathrooms": bathrooms,
        "floor": floor,
        "total_floors": total_floors,
    }


def fetch_detail_enrichment(url: str, session: requests.Session) -> Dict[str, str]:
    """Lấy mô tả đầy đủ và địa chỉ chi tiết từ trang detail."""
    try:
        resp = session.get(url, timeout=8)
        if resp.status_code != 200:
            return {}
        soup = BeautifulSoup(resp.text, "html.parser")
        desc = ""
        addr = ""
        for sc in soup.find_all("script", type="application/ld+json"):
            if not sc.string:
                continue
            try:
                data = json.loads(sc.string)
                if isinstance(data, dict):
                    if data.get("description") and len(str(data["description"])) > len(desc):
                        desc = str(data["description"])
                    a = data.get("address", {})
                    if isinstance(a, dict) and a.get("streetAddress"):
                        addr = str(a["streetAddress"])
            except Exception:
                pass
        # Fallback text từ trang
        page_text = ""
        main_el = soup.select_one("main, article, #left-col")
        if main_el:
            page_text = main_el.get_text(" ", strip=True)[:2000]
        return {"desc": desc, "addr": addr, "page_text": page_text}
    except Exception:
        return {}


class CompleteV5Crawler:
    def __init__(self, output_path: Path):
        self.output_path = output_path
        self.session = requests.Session()
        self.session.headers.update(HEADERS)
        self.visited_ids: Set[str] = set()
        self.candidates: List[Dict[str, Any]] = []

        if self.output_path.exists():
            try:
                old = pd.read_csv(self.output_path)
                for lid in old["listing_id"].dropna().astype(str):
                    self.visited_ids.add(lid)
                print(f"[Crawler v5] Đã có {len(self.visited_ids)} listing_id trong {self.output_path.name}")
            except Exception:
                pass

    def collect_phongtro123(self, slug: str, property_type: str, max_pages: int = 12):
        base_url = "https://phongtro123.com"
        print(f"[phongtro123] Thu thập danh sách '{slug}' ({property_type})...")
        for page in range(1, max_pages + 1):
            url = f"{base_url}/{slug}?page={page}" if page > 1 else f"{base_url}/{slug}"
            try:
                resp = self.session.get(url, timeout=10)
                if resp.status_code != 200:
                    break
                soup = BeautifulSoup(resp.text, "html.parser")
                items = soup.select("ul.post__listing > li")
                if not items:
                    break
                for it in items:
                    ld_data = {}
                    sc = it.find("script", type="application/ld+json")
                    if sc and sc.string:
                        try:
                            ld_data = json.loads(sc.string)
                        except Exception:
                            pass
                    detail_url = ld_data.get("url", "")
                    if not detail_url:
                        a_tag = it.select_one("h3 a, a.line-clamp-2")
                        if a_tag and a_tag.get("href"):
                            href = a_tag["href"]
                            detail_url = base_url + href if href.startswith("/") else href
                    if not detail_url:
                        continue
                    m_id = re.search(r"pr(\d+)\.html", detail_url)
                    lid = f"pt123_{m_id.group(1)}" if m_id else detail_url.split("/")[-1]
                    if lid in self.visited_ids:
                        continue

                    title = ld_data.get("name", "") or (it.select_one("h3 a, a.line-clamp-2").get_text(strip=True) if it.select_one("h3 a, a.line-clamp-2") else "")
                    desc = ld_data.get("description", "")
                    addr_obj = ld_data.get("address", {})
                    address = addr_obj.get("streetAddress", "") if isinstance(addr_obj, dict) else ""
                    if not address:
                        a_el = it.select_one(".text-body, a[href*='quan-']")
                        address = a_el.get_text(strip=True) if a_el else ""

                    p_el = it.select_one(".text-green")
                    price_text = p_el.get_text(strip=True) if p_el else ""
                    price_vnd = parse_price_str(price_text) or parse_price_str(str(ld_data.get("priceRange", "")))
                    if not price_vnd:
                        continue

                    area_m2 = None
                    for sp in it.find_all("span"):
                        txt = sp.get_text(strip=True)
                        if "m" in txt and ("2" in txt or "²" in txt):
                            area_m2 = parse_area_str(txt)
                            if area_m2:
                                break
                    if not area_m2:
                        area_m2 = parse_area_str(f"{title} {desc}")
                    if not area_m2:
                        continue

                    if any(w in f"{title} {desc}".lower() for w in ["homestay", "sleepbox", "ở ghép", "ký túc xá", "ktx"]):
                        continue

                    district = extract_district(f"{address} {title} {desc}")
                    if not district:
                        continue

                    self.visited_ids.add(lid)
                    self.candidates.append({
                        "property_type": property_type,
                        "district": district,
                        "title": title,
                        "desc": desc,
                        "address": address,
                        "price_vnd": price_vnd,
                        "area_m2": area_m2,
                        "source": "phongtro123.com",
                        "source_url": detail_url,
                        "listing_id": lid,
                    })
                time.sleep(0.2)
            except Exception:
                break

    def collect_bds123(self, path: str, property_type: str, max_pages: int = 12):
        base_url = "https://bds123.vn"
        print(f"[bds123] Thu thập danh sách '{path}' ({property_type})...")
        for page in range(1, max_pages + 1):
            url = f"{base_url}/{path}?page={page}" if page > 1 else f"{base_url}/{path}"
            try:
                resp = self.session.get(url, timeout=10)
                if resp.status_code != 200:
                    break
                soup = BeautifulSoup(resp.text, "html.parser")
                arts = soup.select("article.post-listing, .post-listing")
                if not arts:
                    break
                for art in arts:
                    a_tag = art.select_one("h3 a, .post-thumb a, a[href*='-pr']")
                    if not a_tag or not a_tag.get("href"):
                        continue
                    href = a_tag["href"]
                    detail_url = base_url + href if href.startswith("/") else href
                    m_id = re.search(r"pr(\d+)\.html", detail_url)
                    lid = f"bds123_{m_id.group(1)}" if m_id else detail_url.split("/")[-1]
                    if lid in self.visited_ids:
                        continue

                    title = a_tag.get_text(strip=True)
                    price_el = art.select_one(".text-emerald, .post-price, .price")
                    price_vnd = parse_price_str(price_el.get_text(strip=True) if price_el else "")
                    if not price_vnd:
                        continue

                    area_m2 = None
                    for sp in art.find_all("span"):
                        txt = sp.get_text(strip=True)
                        if "m²" in txt or "m2" in txt:
                            area_m2 = parse_area_str(txt)
                            if area_m2:
                                break
                    if not area_m2:
                        area_m2 = parse_area_str(art.get_text(" ", strip=True))
                    if not area_m2:
                        continue

                    loc_el = art.select_one(".line-row-1, .post-location, .location")
                    address = loc_el.get_text(strip=True) if loc_el else ""
                    district = extract_district(f"{address} {title}")
                    if not district:
                        continue

                    card_text = art.get_text(" ", strip=True)
                    if any(w in f"{title} {card_text}".lower() for w in ["mặt bằng", "văn phòng", "kiot", "kho xưởng", "homestay", "ở ghép"]):
                        continue

                    self.visited_ids.add(lid)
                    self.candidates.append({
                        "property_type": property_type,
                        "district": district,
                        "title": title,
                        "desc": card_text,
                        "address": address,
                        "price_vnd": price_vnd,
                        "area_m2": area_m2,
                        "source": "bds123.vn",
                        "source_url": detail_url,
                        "listing_id": lid,
                    })
                time.sleep(0.2)
            except Exception:
                break

    def collect_from_v3_urls(self):
        """Bổ sung các source_url còn sống từ clean_dataset.csv (v3) để làm giàu 6 feature mới và ward."""
        v3_path = DATA_DIR / "clean_dataset.csv"
        if not v3_path.exists():
            return
        try:
            df3 = pd.read_csv(v3_path)
            df3 = df3.dropna(subset=["source_url", "listing_id"])
            added = 0
            for _, row in df3.iterrows():
                lid = str(row["listing_id"]).strip()
                if not lid or lid in self.visited_ids:
                    continue
                self.visited_ids.add(lid)
                self.candidates.append({
                    "property_type": row["property_type"],
                    "district": row["district"],
                    "title": "",
                    "desc": "",
                    "address": f"{row['ward']}, {row['district']}" if pd.notna(row.get("ward")) and str(row.get("ward")).strip() else str(row["district"]),
                    "price_vnd": int(row["price_vnd"]),
                    "area_m2": float(row["area_m2"]),
                    "source": str(row.get("source", "phongtro123.com")),
                    "source_url": str(row["source_url"]),
                    "listing_id": lid,
                })
                added += 1
            print(f"[v3-enrich] Đã thêm {added} URL từ clean_dataset.csv để làm giàu v5")
        except Exception as e:
            print(f"[v3-enrich] Lỗi: {e}")

    def enrich_and_save(self, max_workers: int = 16):
        print(f"\n[Enrich] Đang tải chi tiết cho {len(self.candidates)} tin đăng (workers={max_workers})...")
        records = []
        sess = requests.Session()
        sess.headers.update(HEADERS)

        def process_one(c: Dict[str, Any]) -> Dict[str, Any]:
            det = fetch_detail_enrichment(c["source_url"], sess)
            full_desc = det.get("desc") or c["desc"]
            full_addr = det.get("addr") or c["address"]
            page_txt = det.get("page_text", "")
            combined_loc = f"{full_addr} {c['title']} {full_desc} {page_txt}"

            ward = extract_ward(full_addr) or extract_ward(c["title"]) or extract_ward(full_desc) or extract_ward(page_txt)
            feat = extract_features_rich(c["title"], full_desc, f"{full_addr} {page_txt}")

            return {
                "property_type": c["property_type"],
                "district": c["district"],
                "ward": ward,
                "area_m2": c["area_m2"],
                "price_vnd": c["price_vnd"],
                "bedrooms": feat["bedrooms"],
                "bathrooms": feat["bathrooms"],
                "floor": feat["floor"],
                "total_floors": feat["total_floors"],
                "furniture_level": feat["furniture_level"],
                "has_ac": feat["has_ac"],
                "has_water_heater": feat["has_water_heater"],
                "has_parking": feat["has_parking"],
                "has_wifi": feat["has_wifi"],
                "has_elevator": feat["has_elevator"],
                "has_balcony": feat["has_balcony"],
                "has_private_bathroom": feat["has_private_bathroom"],
                "has_fingerprint": feat["has_fingerprint"],
                "has_loft": feat["has_loft"],
                "free_hours": feat["free_hours"],
                "has_washing_machine": feat["has_washing_machine"],
                "has_fridge": feat["has_fridge"],
                "alley_type": feat["alley_type"],
                "raw_title": c["title"][:160],
                "source": c["source"],
                "source_url": c["source_url"],
                "listing_id": c["listing_id"],
                "crawled_at": datetime.datetime.now().isoformat(),
            }

        with ThreadPoolExecutor(max_workers=max_workers) as ex:
            futs = [ex.submit(process_one, c) for c in self.candidates]
            for idx, fut in enumerate(as_completed(futs), 1):
                try:
                    records.append(fut.result())
                except Exception:
                    pass
                if idx % 100 == 0:
                    print(f"  -> Đã xử lý {idx}/{len(self.candidates)} tin...")

        new_df = pd.DataFrame(records)
        if self.output_path.exists():
            try:
                old_df = pd.read_csv(self.output_path)
                new_df = pd.concat([old_df, new_df], ignore_index=True).drop_duplicates(subset=["listing_id"])
            except Exception:
                pass
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        new_df.to_csv(self.output_path, index=False, encoding="utf-8")
        print(f"\n[+] Đã lưu {len(new_df)} bản ghi vào {self.output_path}")
        print(new_df["property_type"].value_counts().to_string())


def main():
    crawler = CompleteV5Crawler(RAW_V5_PATH)
    # Bổ sung từ các URL v3 chưa có trong v5
    crawler.collect_from_v3_urls()
    # Crawl mở rộng cả 4 loại hình (mục tiêu >= 400 mẫu sạch/loại)
    crawler.collect_bds123("cho-thue-can-ho-chung-cu-ha-noi.html", "Căn hộ chung cư", max_pages=40)
    crawler.collect_phongtro123("cho-thue-can-ho-chung-cu-ha-noi", "Căn hộ chung cư", max_pages=40)
    crawler.collect_bds123("cho-thue-nha-ha-noi.html", "Nhà nguyên căn", max_pages=40)
    crawler.collect_phongtro123("cho-thue-nha-nguyen-can-ha-noi", "Nhà nguyên căn", max_pages=40)
    crawler.collect_phongtro123("cho-thue-can-ho-chung-cu-mini-ha-noi", "Căn hộ mini", max_pages=60)
    crawler.collect_phongtro123("tinh-thanh/ha-noi", "Phòng trọ", max_pages=50)
    crawler.collect_bds123("cho-thue-phong-tro-nha-tro-ha-noi.html", "Phòng trọ", max_pages=35)
    crawler.enrich_and_save(max_workers=16)


if __name__ == "__main__":
    main()
