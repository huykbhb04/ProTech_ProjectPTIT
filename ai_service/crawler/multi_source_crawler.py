"""
Multi-source Crawler for Real-World Rental Data (Smart PropTech ML)
Collects real rental listings from multiple reputable platforms:
1. phongtro123.com (Ha Noi)
2. bds123.vn (Ha Noi)

Covers all 4 target property types:
- Phòng trọ
- Nhà nguyên căn
- Căn hộ chung cư
- Căn hộ mini

Outputs raw data with full provenance tracking:
- property_type, district, ward, area_m2, price_vnd
- bedrooms, bathrooms, floor, total_floors
- furniture_level, has_ac, has_water_heater, has_parking, has_wifi
- source, source_url, listing_id, crawled_at
"""

import os
import sys
import re
import time
import json
import random
import datetime
from pathlib import Path
from typing import List, Dict, Optional, Any, Set
import requests
from bs4 import BeautifulSoup
import pandas as pd

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
    "Accept-Language": "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7",
}

HN_DISTRICTS = [
    'Cầu Giấy', 'Đống Đa', 'Thanh Xuân', 'Nam Từ Liêm', 'Bắc Từ Liêm',
    'Ba Đình', 'Hai Bà Trưng', 'Hoàng Mai', 'Hà Đông', 'Tây Hồ',
    'Long Biên', 'Hoàn Kiếm', 'Gia Lâm', 'Hoài Đức', 'Thanh Trì', 'Đông Anh'
]

# Chuẩn hóa quận
def extract_district(text: str) -> Optional[str]:
    combined = text.lower()
    for d in HN_DISTRICTS:
        pattern = r'\b' + re.escape(d.lower()) + r'\b'
        if re.search(pattern, combined):
            return d
    for d in HN_DISTRICTS:
        if d.lower() in combined:
            return d
    return None

def parse_price_str(text: str) -> Optional[int]:
    if not text:
        return None
    t = text.lower().replace(',', '.')
    
    # Giá bán hoặc thỏa thuận
    if 'thỏa thuận' in t or 'thoa thuan' in t or 'tỷ' in t or 'ty' in t:
        return None
        
    m_trieu = re.search(r'([\d\.]+)\s*(?:triệu|tr)\b', t)
    if m_trieu:
        try:
            val = float(m_trieu.group(1))
            price = int(val * 1_000_000)
            if 500_000 <= price <= 80_000_000:
                return price
        except ValueError:
            pass
            
    m_nghin = re.search(r'([\d\.]+)\s*(?:nghìn|ngàn|k)\b', t)
    if m_nghin:
        try:
            val = float(m_nghin.group(1))
            price = int(val * 1_000)
            if 500_000 <= price <= 80_000_000:
                return price
        except ValueError:
            pass

    m_so = re.search(r'\b(\d{6,8})\b', t.replace('.', '').replace(' ', ''))
    if m_so:
        try:
            price = int(m_so.group(1))
            if 500_000 <= price <= 80_000_000:
                return price
        except ValueError:
            pass
            
    return None

def parse_area_str(text: str) -> Optional[float]:
    if not text:
        return None
    m = re.search(r'([\d\.,]+)\s*(?:m2|m²)', text.lower())
    if m:
        try:
            val = float(m.group(1).replace(',', '.'))
            if 8.0 <= val <= 350.0:
                return round(val, 1)
        except ValueError:
            pass
    return None

def extract_ward(text: str) -> str:
    """Trích xuất phường/xã từ chuỗi địa chỉ."""
    if not text:
        return ''
    m = re.search(r'(?:Phường|P\.)\s+([A-ZÀ-Ỹa-zà-ỹ0-9\s]+?)(?=[,\.]|\b(?:Quận|Huyện|Hà Nội|TP|Thành phố)\b|$)', text, re.IGNORECASE)
    if m:
        w = m.group(1).strip()
        w = re.sub(r'\s+', ' ', w)
        if 2 <= len(w) <= 30:
            return f"Phường {w.title()}"
    m2 = re.search(r'(?:Xã|TT\.|Thị trấn)\s+([A-ZÀ-Ỹa-zà-ỹ0-9\s]+?)(?=[,\.]|\b(?:Quận|Huyện|Hà Nội|TP|Thành phố)\b|$)', text, re.IGNORECASE)
    if m2:
        w = m2.group(1).strip()
        w = re.sub(r'\s+', ' ', w)
        if 2 <= len(w) <= 30:
            return f"Xã {w.title()}"
    # Fallback
    parts = text.split(',')
    if len(parts) >= 2:
        first = parts[0].strip()
        if re.search(r'(?:phường|xã|tt\.)', first.lower()):
            return first
    return ''


from amenity_states import extract_amenity_states, numeric_projection


def extract_features_common(title: str, desc: str, raw_text: str) -> Dict[str, Any]:
    combined = f"{title} {desc} {raw_text}".lower()
    tri_state = extract_amenity_states(combined)
    # Backward-compatible numeric projection: only explicit positive/negative
    # values become 1/0; omitted text stays None and is never a negative.
    binary = numeric_projection(tri_state)
    has_ac = binary["has_ac"]
    has_water_heater = binary["has_water_heater"]
    if any(k in combined for k in ['full nội thất', 'full đồ', 'đủ đồ', 'đầy đủ nội thất', 'full option', 'nội thất cao cấp']):
        furniture_level = 'Nội thất đầy đủ'
    elif any(k in combined for k in ['nhà trống', 'không đồ', 'không nội thất', 'chưa có đồ', 'phòng trống', 'nguyên bản']):
        furniture_level = 'Không nội thất'
    else:
        furniture_level = 'Nội thất cơ bản'
        
    # Phòng ngủ (bedrooms)
    bedrooms = None
    m_pn = re.search(r'(\d+)\s*(?:pn|phòng ngủ|phong ngu|phòng)\b', combined)
    if m_pn:
        try:
            bedrooms = min(max(int(m_pn.group(1)), 1), 10)
        except ValueError:
            pass
            
    # Tầng (floor)
    floor = None
    m_floor = re.search(r'\btầng\s*(\d+)\b', combined)
    if m_floor:
        try:
            floor = min(max(int(m_floor.group(1)), 1), 40)
        except ValueError:
            pass
            
    # Số tầng của nhà (total_floors)
    total_floors = None
    m_tot_floor = re.search(r'(\d+)\s*tầng\b', combined)
    if m_tot_floor:
        try:
            total_floors = min(max(int(m_tot_floor.group(1)), 1), 50)
        except ValueError:
            pass

    # Đặc trưng mở rộng (v4+ enrichment): khóa vân tay, gác xép, giờ giấc, máy giặt, tủ lạnh, loại ngõ
    has_fingerprint = 1 if re.search(r'\b(vân tay|van tay|khóa từ|khoa tu|thẻ từ|the tu|smart lock)\b', combined) else 0
    has_loft = 1 if re.search(r'\b(gác xép|gac xep|gác lửng|gac lung|có gác|co gac)\b', combined) else 0
    free_hours = 1 if re.search(r'\b(giờ giấc tự do|gio giac tu do|không chung chủ|khong chung chu|24/24|tự do)\b', combined) else 0
    has_washing_machine = 1 if re.search(r'\b(máy giặt|may giat)\b', combined) else 0
    has_fridge = 1 if re.search(r'\b(tủ lạnh|tu lanh)\b', combined) else 0

    if re.search(r'\b(mặt phố|mat pho|mặt đường|mat duong|kinh doanh)\b', combined):
        alley_type = 'mat_pho'
    elif re.search(r'\b(ngõ ô tô|ngo o to|ô tô|o to|xe hơi|xe hoi)\b', combined):
        alley_type = 'ngo_o_to'
    elif re.search(r'\b(ngõ|ngo|hẻm|hem)\b', combined):
        alley_type = 'ngo_xe_may'
    else:
        alley_type = 'unknown'

    return {
        **binary,
        "amenity_states": tri_state,
        "alley_type": alley_type,
        "furniture_level": furniture_level,
        "bedrooms": bedrooms,
        "floor": floor,
        "total_floors": total_floors,
    }

class MultiSourceRentalCrawler:
    def __init__(self, output_path: str):
        self.output_path = Path(output_path)
        self.session = requests.Session()
        self.session.headers.update(HEADERS)
        self.visited_ids: Set[str] = set()
        self.records: List[Dict[str, Any]] = []
        self.crawl_batch_id = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        self.stats = {
            "batch_id": self.crawl_batch_id,
            "fetched_candidates": 0,
            "new_listings": 0,
            "skipped_existing": 0,
            "valid_records": 0,
        }
        
        # Load existing raw crawled data if exists to resume & prevent duplicates
        if self.output_path.exists():
            try:
                existing_df = pd.read_csv(self.output_path)
                if 'listing_id' in existing_df.columns:
                    for lid in existing_df['listing_id'].dropna().astype(str):
                        self.visited_ids.add(lid)
                print(f"[Crawler] Đã tải {len(self.visited_ids)} listing_id đã crawl trước đó từ {self.output_path.name}")
            except Exception as e:
                print(f"[Crawler] Lỗi đọc dữ liệu cũ: {e}")

    def crawl_phongtro123_category(self, category_slug: str, property_type: str, max_pages: int = 15):
        base_url = "https://phongtro123.com"
        print(f"\n[phongtro123.com] Bắt đầu crawl danh mục: '{category_slug}' -> Loại: '{property_type}' ({max_pages} trang)")
        
        for page in range(1, max_pages + 1):
            url = f"{base_url}/{category_slug}?page={page}" if page > 1 else f"{base_url}/{category_slug}"
            try:
                resp = self.session.get(url, timeout=10)
                if resp.status_code != 200:
                    print(f"  [!] Trang {page} HTTP {resp.status_code}, dừng danh mục này.")
                    break
                    
                soup = BeautifulSoup(resp.text, 'html.parser')
                items = soup.select('ul.post__listing > li')
                if not items:
                    print(f"  [!] Trang {page} không có tin đăng nào.")
                    break
                    
                new_in_page = 0
                for it in items:
                    ld_data = {}
                    script = it.find('script', type='application/ld+json')
                    if script and script.string:
                        try:
                            ld_data = json.loads(script.string)
                        except Exception:
                            pass
                            
                    detail_url = ld_data.get('url', '')
                    if not detail_url:
                        a_tag = it.select_one('h3 a, a.line-clamp-2')
                        if a_tag and a_tag.get('href'):
                            href = a_tag['href']
                            detail_url = base_url + href if href.startswith('/') else href
                            
                    listing_id = ""
                    if detail_url:
                        m_id = re.search(r'pr(\d+)\.html', detail_url)
                        listing_id = f"pt123_{m_id.group(1)}" if m_id else detail_url.split('/')[-1]
                    if not listing_id:
                        continue
                        
                    if listing_id in self.visited_ids:
                        self.stats["skipped_existing"] += 1
                        continue
                    self.visited_ids.add(listing_id)
                    self.stats["fetched_candidates"] += 1
                    
                    title = ld_data.get('name', '')
                    if not title:
                        t_el = it.select_one('h3 a, a.line-clamp-2')
                        title = t_el.get_text(strip=True) if t_el else ''
                        
                    desc = ld_data.get('description', '')
                    if not desc:
                        d_el = it.select_one('p.line-clamp-2, .post__summary')
                        desc = d_el.get_text(strip=True) if d_el else ''
                        
                    addr_obj = ld_data.get('address', {})
                    address = addr_obj.get('streetAddress', '') if isinstance(addr_obj, dict) else ''
                    if not address:
                        a_el = it.select_one('.text-body, a[href*="quan-"]')
                        address = a_el.get_text(strip=True) if a_el else ''
                        
                    district = extract_district(f"{address} {title} {desc}")
                    if not district:
                        continue
                        
                    # Price extraction
                    p_el = it.select_one('.text-green')
                    price_text = p_el.get_text(strip=True) if p_el else ''
                    price_vnd = parse_price_str(price_text) or parse_price_str(str(ld_data.get('priceRange', '')))
                    if not price_vnd:
                        continue
                        
                    # Area extraction
                    area_m2 = None
                    for span in it.find_all('span'):
                        txt = span.get_text(strip=True)
                        if 'm' in txt and ('2' in txt or '²' in txt):
                            area_m2 = parse_area_str(txt)
                            if area_m2:
                                break
                    if not area_m2:
                        area_m2 = parse_area_str(f"{title} {desc}")
                    if not area_m2:
                        continue
                        
                    # Semantic verification for property type
                    comb_text = f"{title} {desc}".lower()
                    assigned_type = property_type
                    
                    # Loai bo homestay, sleepbox, ghep
                    if any(w in comb_text for w in ['homestay', 'sleepbox', 'ở ghép', 'o ghep', 'ký túc xá', 'ktx']):
                        continue
                        
                    feat = extract_features_common(title, desc, f"{address} {price_text}")
                    
                    ward = extract_ward(f"{address} {title} {desc}")
                    
                    record = {
                        'property_type': assigned_type,
                        'district': district,
                        'ward': ward,
                        'area_m2': area_m2,
                        'price_vnd': price_vnd,
                        'bedrooms': feat['bedrooms'],
                        'bathrooms': None,
                        'floor': feat['floor'],
                        'total_floors': feat['total_floors'],
                        'furniture_level': feat['furniture_level'],
                        'has_ac': feat['has_ac'],
                        'has_water_heater': feat['has_water_heater'],
                        'has_parking': feat['has_parking'],
                        'has_wifi': feat['has_wifi'],
                        'has_elevator': feat['has_elevator'],
                        'has_balcony': feat['has_balcony'],
                        'has_private_bathroom': feat['has_private_bathroom'],
                        'has_fingerprint': feat['has_fingerprint'],
                        'has_loft': feat['has_loft'],
                        'free_hours': feat['free_hours'],
                        'has_washing_machine': feat['has_washing_machine'],
                        'has_fridge': feat['has_fridge'],
                        'amenity_states': json.dumps(feat['amenity_states'], ensure_ascii=False),
                        'alley_type': feat['alley_type'],
                        'raw_title': title[:160],
                        'source': 'phongtro123.com',
                        'source_url': detail_url,
                        'listing_id': listing_id,
                        'crawled_at': datetime.datetime.now().isoformat()
                    }
                    self.records.append(record)
                    self.stats["valid_records"] += 1
                    self.stats["new_listings"] += 1
                    new_in_page += 1
                    
                print(f"  -> Trang {page}: Thu thập được {new_in_page} tin hợp lệ. (Tổng tích lũy: {len(self.records)})")
                time.sleep(random.uniform(0.3, 0.6))
                
            except Exception as e:
                print(f"  [!] Lỗi khi crawl trang {page}: {e}")
                time.sleep(1)

    def crawl_bds123_category(self, category_path: str, property_type: str, max_pages: int = 15):
        base_url = "https://bds123.vn"
        print(f"\n[bds123.vn] Bắt đầu crawl danh mục: '{category_path}' -> Loại: '{property_type}' ({max_pages} trang)")
        
        for page in range(1, max_pages + 1):
            url = f"{base_url}/{category_path}?page={page}" if page > 1 else f"{base_url}/{category_path}"
            try:
                resp = self.session.get(url, timeout=10)
                if resp.status_code != 200:
                    print(f"  [!] Trang {page} HTTP {resp.status_code}, dừng danh mục này.")
                    break
                    
                soup = BeautifulSoup(resp.text, 'html.parser')
                articles = soup.select('article.post-listing, .post-listing')
                if not articles:
                    print(f"  [!] Trang {page} không tìm thấy article.post-listing nào.")
                    break
                    
                new_in_page = 0
                for art in articles:
                    a_tag = art.select_one('h3 a, .post-thumb a, a[href*="-pr"]')
                    if not a_tag or not a_tag.get('href'):
                        continue
                    href = a_tag['href']
                    detail_url = base_url + href if href.startswith('/') else href
                    
                    m_id = re.search(r'pr(\d+)\.html', detail_url)
                    listing_id = f"bds123_{m_id.group(1)}" if m_id else detail_url.split('/')[-1]
                    
                    if listing_id in self.visited_ids:
                        self.stats["skipped_existing"] += 1
                        continue
                    self.visited_ids.add(listing_id)
                    self.stats["fetched_candidates"] += 1
                    
                    title = a_tag.get_text(strip=True)
                    if not title:
                        h3 = art.select_one('h3')
                        title = h3.get_text(strip=True) if h3 else ''
                        
                    # Price & Area
                    price_el = art.select_one('.text-emerald, .post-price, .price')
                    price_text = price_el.get_text(strip=True) if price_el else ''
                    price_vnd = parse_price_str(price_text)
                    if not price_vnd:
                        continue
                        
                    area_m2 = None
                    for span in art.find_all('span'):
                        txt = span.get_text(strip=True)
                        if 'm²' in txt or 'm2' in txt:
                            area_m2 = parse_area_str(txt)
                            if area_m2:
                                break
                    if not area_m2:
                        area_m2 = parse_area_str(art.get_text(strip=True))
                    if not area_m2:
                        continue
                        
                    # Location
                    loc_el = art.select_one('.line-row-1, .post-location, .location')
                    loc_text = loc_el.get_text(strip=True) if loc_el else ''
                    district = extract_district(f"{loc_text} {title}")
                    if not district:
                        continue
                        
                    # Bedrooms
                    bedrooms = None
                    for span in art.find_all('span'):
                        txt = span.get_text(strip=True)
                        m_pn = re.search(r'(\d+)\s*pn\b', txt.lower())
                        if m_pn:
                            bedrooms = int(m_pn.group(1))
                            break
                            
                    full_card_text = art.get_text(separator=' ', strip=True)
                    
                    # Loại bỏ homestay, mặt bằng, văn phòng
                    comb_lower = f"{title} {full_card_text}".lower()
                    if any(w in comb_lower for w in ['mặt bằng', 'văn phòng', 'kiot', 'kho xưởng', 'homestay', 'ở ghép']):
                        continue
                        
                    feat = extract_features_common(title, '', full_card_text)
                    if bedrooms is None and feat['bedrooms']:
                        bedrooms = feat['bedrooms']
                        
                    ward = extract_ward(loc_text) or (loc_text.split(',')[0].strip() if 'Phường' in loc_text or 'Xã' in loc_text else '')
                    
                    record = {
                        'property_type': property_type,
                        'district': district,
                        'ward': ward,
                        'area_m2': area_m2,
                        'price_vnd': price_vnd,
                        'bedrooms': bedrooms,
                        'bathrooms': None,
                        'floor': feat['floor'],
                        'total_floors': feat['total_floors'],
                        'furniture_level': feat['furniture_level'],
                        'has_ac': feat['has_ac'],
                        'has_water_heater': feat['has_water_heater'],
                        'has_parking': feat['has_parking'],
                        'has_wifi': feat['has_wifi'],
                        'has_elevator': feat['has_elevator'],
                        'has_balcony': feat['has_balcony'],
                        'has_private_bathroom': feat['has_private_bathroom'],
                        'has_fingerprint': feat['has_fingerprint'],
                        'has_loft': feat['has_loft'],
                        'free_hours': feat['free_hours'],
                        'has_washing_machine': feat['has_washing_machine'],
                        'has_fridge': feat['has_fridge'],
                        'amenity_states': json.dumps(feat['amenity_states'], ensure_ascii=False),
                        'alley_type': feat['alley_type'],
                        'raw_title': title[:160],
                        'source': 'bds123.vn',
                        'source_url': detail_url,
                        'listing_id': listing_id,
                        'crawled_at': datetime.datetime.now().isoformat()
                    }
                    self.records.append(record)
                    self.stats["valid_records"] += 1
                    self.stats["new_listings"] += 1
                    new_in_page += 1
                    
                print(f"  -> Trang {page}: Thu thập được {new_in_page} tin hợp lệ. (Tổng tích lũy: {len(self.records)})")
                time.sleep(random.uniform(0.3, 0.6))
                
            except Exception as e:
                print(f"  [!] Lỗi khi crawl trang {page}: {e}")
                time.sleep(1)

    def save(self):
        if not self.records:
            print("[Crawler] Không có bản ghi mới để lưu.")
            return
            
        new_df = pd.DataFrame(self.records)
        new_df["crawl_batch_id"] = self.crawl_batch_id
        if self.output_path.exists():
            try:
                old_df = pd.read_csv(self.output_path)
                old_ids = set(old_df.get("listing_id", pd.Series(dtype=str)).dropna().astype(str))
                combined_df = pd.concat([old_df, new_df], ignore_index=True)
                combined_df = combined_df.drop_duplicates(subset=['listing_id'], keep='last')
                updated_ids = int(sum(1 for lid in new_df['listing_id'].astype(str) if lid in old_ids))
            except Exception:
                combined_df = new_df
                updated_ids = 0
        else:
            combined_df = new_df
            updated_ids = 0
            
        self.stats["updated_listings"] = int(locals().get("updated_ids", 0))
        self.stats["duplicate_rows_removed"] = int(len(old_df) + len(new_df) - len(combined_df)) if 'old_df' in locals() else 0
        os.makedirs(self.output_path.parent, exist_ok=True)
        batch_dir = self.output_path.parent / "crawl_batches"
        batch_dir.mkdir(parents=True, exist_ok=True)
        batch_path = batch_dir / f"{self.crawl_batch_id}.csv"
        new_df.to_csv(batch_path, index=False, encoding='utf-8')
        report_path = batch_dir / f"{self.crawl_batch_id}.json"
        report_path.write_text(json.dumps({**self.stats, "batch_file": str(batch_path), "snapshot_file": str(self.output_path)}, ensure_ascii=False, indent=2), encoding='utf-8')
        combined_df.to_csv(self.output_path, index=False, encoding='utf-8')
        print("\n=== CRAWL BATCH REPORT ===")
        print(json.dumps(self.stats, ensure_ascii=False, indent=2))
        print("\n=== PHÂN BỐ NGUỒN CRAWL ===")
        print(combined_df['source'].value_counts().to_string())
        print("\n=== PHÂN BỐ 4 LOẠI PHÒNG ===")
        print(combined_df['property_type'].value_counts().to_string())
        print("\n=== PHÂN BỐ QUẬN/HUYỆN (TOP 10) ===")
        print(combined_df['district'].value_counts().head(10).to_string())


def main():
    raw_output = "D:/DA/ProTech_ProjectPTIT-hieu/ai_service/data/raw_crawled_data.csv"
    crawler = MultiSourceRentalCrawler(raw_output)
    
    # 1. Căn hộ chung cư (bds123 & phongtro123)
    crawler.crawl_bds123_category("cho-thue-can-ho-chung-cu-ha-noi.html", "Căn hộ chung cư", max_pages=30)
    crawler.crawl_phongtro123_category("cho-thue-can-ho-chung-cu-ha-noi", "Căn hộ chung cư", max_pages=30)
    
    # 2. Nhà nguyên căn (bds123 & phongtro123)
    crawler.crawl_bds123_category("cho-thue-nha-ha-noi.html", "Nhà nguyên căn", max_pages=30)
    crawler.crawl_phongtro123_category("cho-thue-nha-nguyen-can-ha-noi", "Nhà nguyên căn", max_pages=30)
    
    # 3. Căn hộ mini / Chung cư mini (phongtro123)
    crawler.crawl_phongtro123_category("cho-thue-can-ho-chung-cu-mini-ha-noi", "Căn hộ mini", max_pages=35)
    
    # 4. Phòng trọ (phongtro123 & bds123)
    crawler.crawl_phongtro123_category("tinh-thanh/ha-noi", "Phòng trọ", max_pages=35)
    crawler.crawl_bds123_category("cho-thue-phong-tro-nha-tro-ha-noi.html", "Phòng trọ", max_pages=25)
    
    crawler.save()

if __name__ == "__main__":
    main()
