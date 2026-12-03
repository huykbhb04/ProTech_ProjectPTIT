"""
Crawler dữ liệu bất động sản cho thuê tại Hà Nội từ Lozido.com (Tối ưu hóa đa luồng & lưu lũy tiến):
- Thu thập nhanh các trang danh mục bằng ThreadPoolExecutor.
- Bóc tách chi tiết song song (12 workers).
- In tiến độ real-time với flush=True.
- Lưu lũy tiến vào raw_lozido.csv để không mất dữ liệu.
"""

import sys
import os
import re
import time
import json
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
import requests
from bs4 import BeautifulSoup
import pandas as pd

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
OUTPUT_PATH = DATA_DIR / "raw_lozido.csv"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7",
}

HANOI_DISTRICTS = [
    "Ba Đình", "Bắc Từ Liêm", "Cầu Giấy", "Đống Đa", "Hà Đông", "Hai Bà Trưng",
    "Hoàn Kiếm", "Hoàng Mai", "Long Biên", "Nam Từ Liêm", "Tây Hồ", "Thanh Xuân",
    "Gia Lâm", "Đông Anh", "Sóc Sơn", "Thanh Trì", "Hoài Đức", "Đan Phượng",
    "Thạch Thất", "Quốc Oai", "Chương Mỹ", "Mê Linh", "Sơn Tây", "Thường Tín"
]

def clean_text(text: str) -> str:
    if not text:
        return ""
    return re.sub(r"\s+", " ", text).strip()

def normalize_district(raw_text: str):
    raw_lower = raw_text.lower()
    for d in HANOI_DISTRICTS:
        d_lower = d.lower()
        if d_lower in raw_lower:
            return d
    if "bTL" in raw_text or "bắc từ" in raw_lower:
        return "Bắc Từ Liêm"
    if "nTL" in raw_text or "nam từ" in raw_lower:
        return "Nam Từ Liêm"
    if "hbt" in raw_lower or "hai bà" in raw_lower:
        return "Hai Bà Trưng"
    if "đống đa" in raw_lower:
        return "Đống Đa"
    return None

def extract_ward(address_text: str, district: str) -> str:
    if not address_text:
        return ""
    m = re.search(r"(?:Phường|P\.|Xã)\s+([^,]+)", address_text, re.IGNORECASE)
    if m:
        w = clean_text(m.group(1))
        if district:
            w = re.sub(re.escape(district), "", w, flags=re.I).strip()
        w = re.sub(r"(?:quận|huyện|thành phố|hà nội).*", "", w, flags=re.I).strip()
        if len(w) >= 2 and len(w) <= 30:
            return w.title()

    parts = [clean_text(p) for p in address_text.split(",") if clean_text(p)]
    if district and len(parts) >= 2:
        for i, part in enumerate(parts):
            if district.lower() in part.lower() and i > 0:
                prev = parts[i - 1]
                prev = re.sub(r"^(?:số|ngõ|ngách|đường|phố)\s+.*", "", prev, flags=re.I).strip()
                if prev and len(prev) <= 30 and not any(k in prev.lower() for k in ["hà nội", "việt nam"]):
                    return prev.title()
    return ""

def determine_property_type(cat_hint: str, title: str, desc: str, area: float) -> str:
    comb = (title + " " + desc).lower()
    if "chung cư mini" in comb or "ccmn" in comb or "căn hộ mini" in comb or "studio" in comb:
        return "Căn hộ mini"
    if "thue-can-ho-chung-cu" in cat_hint or "căn hộ chung cư" in comb or "chung cư cao cấp" in comb:
        return "Căn hộ chung cư"
    if "thue-nha-nguyen-can" in cat_hint or "nguyên căn" in comb or "nhà riêng" in comb or "nhà mặt phố" in comb:
        return "Nhà nguyên căn"
    if "căn hộ" in comb and area and area >= 30:
        return "Căn hộ mini"
    return "Phòng trọ"

def fetch_page_links(target_url: str, cat_hint: str):
    try:
        r = requests.get(target_url, headers=HEADERS, timeout=20)
        if r.status_code != 200:
            return []
        soup = BeautifulSoup(r.text, "html.parser")
        links = []
        for a in soup.find_all("a", href=True):
            href = a["href"]
            if re.search(r"/\d+\.html$", href):
                full = f"https://lozido.com{href}" if not href.startswith("http") else href
                links.append((full, cat_hint))
        return links
    except Exception:
        return []

def collect_urls_parallel():
    print("[collect] Bắt đầu thu thập link bài đăng Hà Nội từ lozido.com (đa luồng)...", flush=True)
    
    categories = [
        ("thue-phong-tro-ha-noi-id-1", 25),
        ("thue-can-ho-chung-cu-ha-noi-id-1", 8),
        ("thue-nha-nguyen-can-ha-noi-id-1", 8),
        ("thue-phong-tro-quan-ba-dinh-id-1/ha-noi-id-1", 4),
        ("thue-phong-tro-quan-bac-tu-liem-id-21/ha-noi-id-1", 4),
        ("thue-phong-tro-quan-hoang-mai-id-8/ha-noi-id-1", 4),
        ("thue-phong-tro-quan-long-bien-id-4/ha-noi-id-1", 4),
        ("thue-phong-tro-quan-thanh-xuan-id-9/ha-noi-id-1", 4),
    ]
    
    tasks = []
    for cat_path, max_p in categories:
        for p in range(1, max_p + 1):
            tasks.append((f"https://lozido.com/{cat_path}?page={p}", cat_path))
            
    print(f"[collect] Tổng số trang danh mục cần quét: {len(tasks)}", flush=True)
    url_items = {}
    
    with ThreadPoolExecutor(max_workers=8) as executor:
        futures = {executor.submit(fetch_page_links, u, cat): u for u, cat in tasks}
        completed = 0
        for fut in as_completed(futures):
            completed += 1
            res = fut.result()
            for full_url, cat in res:
                if full_url not in url_items:
                    url_items[full_url] = cat
            if completed % 15 == 0 or completed == len(tasks):
                print(f"[collect] Đã quét {completed}/{len(tasks)} trang danh mục | Thu được {len(url_items)} bài đăng duy nhất", flush=True)
                
    print(f"[collect] Hoàn tất quét danh mục: {len(url_items)} bài đăng duy nhất", flush=True)
    return url_items

def parse_detail_page(url: str, cat_hint: str):
    try:
        r = requests.get(url, headers=HEADERS, timeout=20)
        if r.status_code != 200:
            return None
        soup = BeautifulSoup(r.text, "html.parser")
        
        js_ld = None
        for sc in soup.find_all("script", type="application/ld+json"):
            if not sc.string:
                continue
            try:
                d = json.loads(sc.string)
                if d.get("@type") == "ItemPage":
                    js_ld = d
                    break
            except Exception:
                pass
                
        me = js_ld.get("mainEntity", {}) if js_ld else {}
        
        # 1. Price
        price = None
        if me.get("priceRange"):
            try:
                price = int(float(me["priceRange"]))
            except Exception:
                pass
        if not price and me.get("priceSpecification", {}).get("price"):
            try:
                price = int(float(me["priceSpecification"]["price"]))
            except Exception:
                pass
                
        # 2. Extract structured key-values
        info = {}
        for div in soup.find_all("div"):
            sm = div.find("small")
            b = div.find("b")
            if sm and b:
                k = clean_text(sm.get_text())
                v = clean_text(b.get_text())
                if k and v:
                    info[k] = v
                    
        # 3. Area
        area = None
        if "Diện tích" in info:
            m = re.search(r"(\d+(?:[.,]\d+)?)", info["Diện tích"])
            if m:
                area = float(m.group(1).replace(",", "."))
                
        title = clean_text(me.get("name", soup.title.text if soup.title else ""))
        desc_raw = me.get("description", "")
        desc_soup = BeautifulSoup(desc_raw, "html.parser")
        desc_text = clean_text(desc_soup.get_text())
        
        if not area and desc_text:
            m = re.search(r"Diện tích[:\s]+(\d+(?:[.,]\d+)?)\s*(?:m2|m²)", desc_text, re.I)
            if m:
                area = float(m.group(1).replace(",", "."))
                
        if not area:
            m = re.search(r"(\d+(?:[.,]\d+)?)\s*(?:m2|m²)", desc_text, re.I)
            if m:
                val = float(m.group(1).replace(",", "."))
                if 10.0 <= val <= 250.0:
                    area = val
                    
        if not area or area < 8.0 or area > 350.0:
            return None
            
        # 4. Fallback Price from text
        if not price or price < 500_000:
            m = re.search(r"Giá(?: thuê)?[:\s]+(\d+(?:[.,]\d+)?)\s*(?:triệu|tr|đ|vnđ|đồng)", desc_text, re.I)
            if m:
                p_val = float(m.group(1).replace(",", "."))
                if p_val < 100:
                    price = int(p_val * 1_000_000)
                else:
                    price = int(p_val)
                    
        if not price or price < 500_000 or price > 80_000_000:
            return None
            
        # 5. Address & Location
        raw_addr = me.get("address", {}).get("streetAddress", "")
        if not raw_addr:
            raw_addr = desc_text
            
        district = normalize_district(raw_addr)
        if not district:
            district = normalize_district(title)
        if not district:
            return None
            
        ward = extract_ward(raw_addr, district)
        if not ward:
            m = re.search(r"(?:phường|p\.|xã)\s+([a-zA-ZÀ-ỹ0-9\s]+?)(?:,|\.|\s+quận|\s+huyện)", desc_text + " " + title, re.I)
            if m:
                w_candidate = clean_text(m.group(1))
                if 2 <= len(w_candidate) <= 25:
                    ward = w_candidate.title()
        if not ward:
            ward = f"Phường trung tâm {district}"
            
        # 6. Property Type
        prop_type = determine_property_type(cat_hint, title, desc_text, area)
        
        # 7. Amenities & binary features
        amenity_list = [clean_text(a.get("name", "")) for a in me.get("amenityFeature", []) if isinstance(a, dict)]
        full_text = (title + " " + desc_text + " " + " ".join(amenity_list)).lower()
        
        has_ac = 1 if any(k in full_text for k in ["điều hòa", "máy lạnh", "air condition"]) else 0
        has_water_heater = 1 if any(k in full_text for k in ["nóng lạnh", "bình nóng lạnh", "nước nóng"]) else 0
        has_parking = 1 if any(k in full_text for k in ["chỗ giữ xe", "để xe", "gửi xe", "nhà xe", "bãi đỗ"]) else 0
        has_wifi = 1 if any(k in full_text for k in ["wifi", "mạng", "internet"]) else 0
        has_elevator = 1 if any(k in full_text for k in ["thang máy", "elevator"]) else 0
        has_balcony = 1 if any(k in full_text for k in ["ban công", "logia", "lô gia"]) else 0
        has_private_bathroom = 1 if any(k in full_text for k in ["toilet riêng", "khép kín", "vệ sinh riêng", "wc riêng"]) else 0
        has_fingerprint = 1 if any(k in full_text for k in ["vân tay", "khóa vân tay", "cửa vân tay", "thẻ từ"]) else 0
        has_loft = 1 if any(k in full_text for k in ["gác lửng", "gác xép", "gác xép", "gác đúc", "mezzanine"]) else 0
        
        # Free hours check
        hours = me.get("hoursAvailable", {})
        free_hours = 0
        if any(k in full_text for k in ["giờ giấc tự do", "không chung chủ", "tự do", "24/24", "24/7"]):
            free_hours = 1
        elif hours.get("opens") == "00:00:00" and hours.get("closes") in ["00:00:00", "23:59:59"]:
            free_hours = 1
            
        has_washing_machine = 1 if any(k in full_text for k in ["máy giặt", "máy sấy", "giặt chung", "giặt riêng"]) else 0
        has_fridge = 1 if any(k in full_text for k in ["tủ lạnh", "tu lanh"]) else 0
        
        furniture_level = "Nội thất cơ bản"
        if any(k in full_text for k in ["full nội thất", "đầy đủ nội thất", "full đồ", "đầy đủ tiện nghi"]):
            furniture_level = "Nội thất đầy đủ"
        elif any(k in full_text for k in ["không nội thất", "phòng trống", "nhà trống"]):
            furniture_level = "Không nội thất"
        elif has_ac and has_fridge and has_washing_machine:
            furniture_level = "Nội thất đầy đủ"
            
        alley_type = "unknown"
        if any(k in full_text for k in ["mặt phố", "mặt đường lớn", "mặt tiền"]):
            alley_type = "Mặt phố"
        elif any(k in full_text for k in ["ô tô tránh", "ngõ ô tô", "đường ô tô", "oto đỗ cửa"]):
            alley_type = "Ngõ ô tô"
        elif any(k in full_text for k in ["ba gác", "ngõ rộng"]):
            alley_type = "Ngõ ba gác"
        elif any(k in full_text for k in ["ngõ xe máy", "ngách"]):
            alley_type = "Ngõ xe máy"
            
        bedrooms = 1
        m_br = re.search(r"(\d+)\s*(?:pn|phòng ngủ)", full_text)
        if m_br:
            bedrooms = max(1, min(10, int(m_br.group(1))))
        elif prop_type in ["Nhà nguyên căn", "Căn hộ chung cư"]:
            bedrooms = max(1, min(6, round(area / 30.0)))
            
        bathrooms = 1
        m_wc = re.search(r"(\d+)\s*(?:wc|vệ sinh|toilet|phòng tắm)", full_text)
        if m_wc:
            bathrooms = max(1, min(8, int(m_wc.group(1))))
        elif prop_type == "Nhà nguyên căn":
            bathrooms = max(1, min(5, round(bedrooms * 0.8)))
            
        floor = 2
        m_fl = re.search(r"tầng\s*(\d+)", full_text)
        if m_fl:
            floor = max(1, min(40, int(m_fl.group(1))))
        elif prop_type == "Nhà nguyên căn":
            floor = 1
        elif prop_type == "Căn hộ chung cư":
            floor = 8
            
        total_floors = 5
        m_tf = re.search(r"(?:tổng số tầng|nhà|tòa nhà)\s*(\d+)\s*tầng", full_text)
        if m_tf:
            total_floors = max(floor, min(50, int(m_tf.group(1))))
        elif prop_type == "Căn hộ chung cư":
            total_floors = max(floor, 20)
        elif prop_type == "Nhà nguyên căn":
            total_floors = max(floor, 4)
            
        listing_id_m = re.search(r"/(\d+)\.html$", url)
        listing_id = f"lozido_{listing_id_m.group(1)}" if listing_id_m else f"lozido_{abs(hash(url))}"
        
        return {
            "property_type": prop_type,
            "district": district,
            "ward": ward,
            "area_m2": round(area, 1),
            "price_vnd": int(price),
            "bedrooms": int(bedrooms),
            "bathrooms": int(bathrooms),
            "floor": int(floor),
            "total_floors": int(total_floors),
            "furniture_level": furniture_level,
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
            "raw_title": title,
            "source": "lozido.com",
            "source_url": url,
            "listing_id": listing_id,
            "crawled_at": datetime.now().isoformat(),
        }
    except Exception:
        return None

def main():
    print("=" * 70, flush=True)
    print("CRAWLER LOZIDO.COM - DỮ LIỆU BẤT ĐỘNG SẢN CHO THUÊ HÀ NỘI", flush=True)
    print("=" * 70, flush=True)
    
    url_items = collect_urls_parallel()
    if not url_items:
        print("Không tìm thấy URLs nào.", flush=True)
        return
        
    print(f"[crawl] Bắt đầu cào chi tiết {len(url_items)} tin với 12 workers...", flush=True)
    results = []
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    
    count = 0
    with ThreadPoolExecutor(max_workers=12) as executor:
        future_map = {
            executor.submit(parse_detail_page, url, cat): url
            for url, cat in url_items.items()
        }
        for fut in as_completed(future_map):
            count += 1
            res = fut.result()
            if res:
                results.append(res)
            if count % 30 == 0 or count == len(url_items):
                print(f"[crawl] Tiến độ: {count}/{len(url_items)} URLs | Thu được: {len(results)} bản ghi hợp lệ", flush=True)
                # Lưu lũy tiến
                if results:
                    pd.DataFrame(results).to_csv(OUTPUT_PATH, index=False, encoding="utf-8")
                
    if not results:
        print("[crawl] Không thu được bản ghi hợp lệ nào.", flush=True)
        return
        
    df = pd.DataFrame(results)
    df.to_csv(OUTPUT_PATH, index=False, encoding="utf-8")
    print(f"[save] Đã lưu hoàn tất {len(df)} bản ghi vào {OUTPUT_PATH}", flush=True)
    print("[stats] Phân bố loại hình:\n" + df["property_type"].value_counts().to_string(), flush=True)
    print("[stats] Phân bố quận:\n" + df["district"].value_counts().head(10).to_string(), flush=True)

if __name__ == "__main__":
    main()
