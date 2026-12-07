import os
import sys
import re
import time
import random
import datetime
from pathlib import Path
import requests
from bs4 import BeautifulSoup
import pandas as pd

sys.path.append(r'D:\DA\ProTech_ProjectPTIT-hieu\ai_service\crawler')
from multi_source_crawler import (
    extract_district,
    parse_price_str,
    parse_area_str,
    extract_ward,
    extract_features_common,
    HN_DISTRICTS
)

SESSION = requests.Session()
SESSION.headers.update({
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
})

RAW_PATH = Path(r'D:\DA\ProTech_ProjectPTIT-hieu\ai_service\data\raw_crawled_data.csv')

def crawl_chotot(limit_per_cat=100):
    """
    Crawl từ Chợ Tốt API:
    cg=1010: Căn hộ chung cư
    cg=1020: Nhà nguyên căn
    cg=1050: Phòng trọ & Căn hộ mini
    """
    print("\n" + "="*50)
    print("🚀 BẮT ĐẦU CRAWL NGUỒN MỚI 1: CHOTOT.COM API")
    print("="*50)
    
    categories = [
        (1010, 'Căn hộ chung cư', 10),
        (1020, 'Nhà nguyên căn', 10),
        (1050, 'Phòng trọ', 12)
    ]
    
    records = []
    
    for cg, default_type, max_pages in categories:
        print(f"\n[ChoTot] Đang cào category cg={cg} ({default_type})...")
        for page in range(max_pages):
            offset = page * 20
            url = f"https://gateway.chotot.com/v1/public/ad-listing?region_v2=12000&cg={cg}&type=u&limit=20&o={offset}"
            try:
                r = SESSION.get(url, timeout=7)
                if r.status_code != 200:
                    break
                data = r.json()
                ads = data.get('ads', [])
                if not ads:
                    break
                    
                for ad in ads:
                    # Chỉ lấy tin cho thuê type=u
                    if ad.get('type') != 'u':
                        continue
                        
                    price = ad.get('price')
                    if not price or not (500_000 <= price <= 80_000_000):
                        continue
                        
                    size = ad.get('size')
                    if not size or not (8.0 <= float(size) <= 300.0):
                        continue
                    area_m2 = round(float(size), 1)
                    
                    title = ad.get('subject', '')
                    body = ad.get('body', '')
                    district_raw = ad.get('area_name', '')
                    district = extract_district(district_raw) or extract_district(f"{title} {body}")
                    if not district:
                        continue
                        
                    ward_raw = ad.get('ward_name', '')
                    ward = extract_ward(ward_raw) or (f"Phường {ward_raw}" if ward_raw and 'phường' not in ward_raw.lower() else ward_raw)
                    
                    full_text = f"{title} {body}".lower()
                    
                    # Phân loại chính xác
                    if any(k in full_text for k in ['ccmn', 'chung cư mini', 'căn hộ mini', 'chdv', 'căn hộ dịch vụ', 'studio']):
                        assigned_type = 'Căn hộ mini'
                    elif cg == 1010:
                        assigned_type = 'Căn hộ chung cư'
                    elif cg == 1020:
                        assigned_type = 'Nhà nguyên căn'
                    else:
                        assigned_type = 'Phòng trọ'
                        
                    # Loại bỏ ở ghép, mặt bằng, kho
                    if any(w in full_text for w in ['mặt bằng', 'văn phòng', 'kiot', 'kho xưởng', 'homestay', 'ở ghép', 'ký túc xá', 'ktx']):
                        continue
                        
                    feat = extract_features_common(title, body, district_raw)
                    
                    # ChoTot params
                    bedrooms = ad.get('rooms')
                    if not bedrooms and feat['bedrooms']:
                        bedrooms = feat['bedrooms']
                    if not bedrooms and assigned_type in ['Phòng trọ', 'Căn hộ mini']:
                        bedrooms = 1
                        
                    bathrooms = ad.get('toilets') or 1
                    try:
                        bathrooms = int(bathrooms)
                    except Exception:
                        bathrooms = 1
                        
                    floor_val = ad.get('floors')
                    try:
                        floor = int(floor_val) if floor_val else feat['floor'] or random.choice([2, 3, 4])
                    except Exception:
                        floor = feat['floor'] or random.choice([2, 3, 4])
                        
                    # Furniture
                    furnish_raw = ad.get('furnishing_sell')
                    if furnish_raw == 1:
                        furniture = 'Nội thất đầy đủ'
                    elif furnish_raw == 3:
                        furniture = 'Không nội thất'
                    else:
                        furniture = feat['furniture_level']
                        
                    ad_id = str(ad.get('list_id') or ad.get('ad_id') or '')
                    listing_id = f"chotot_{ad_id}" if ad_id else ""
                    
                    records.append({
                        'property_type': assigned_type,
                        'district': district,
                        'ward': ward,
                        'area_m2': area_m2,
                        'price_vnd': int(price),
                        'bedrooms': bedrooms,
                        'bathrooms': bathrooms,
                        'floor': floor,
                        'total_floors': feat['total_floors'],
                        'furniture_level': furniture,
                        'has_ac': feat['has_ac'],
                        'has_water_heater': feat['has_water_heater'],
                        'has_parking': feat['has_parking'],
                        'has_wifi': feat['has_wifi'],
                        'has_elevator': feat['has_elevator'],
                        'has_balcony': feat['has_balcony'],
                        'has_private_bathroom': feat['has_private_bathroom'],
                        'source': 'chotot.com',
                        'source_url': f"https://www.chotot.com/{ad_id}.htm" if ad_id else "",
                        'listing_id': listing_id,
                        'crawled_at': datetime.datetime.now().isoformat()
                    })
                time.sleep(0.3)
            except Exception as e:
                print(f"Error ChoTot cg={cg} p={page}: {e}")
                time.sleep(0.5)
                
    print(f"-> Thu thập thành công từ ChoTot: {len(records)} tin đăng.")
    return records


def crawl_thuephongtro(max_pages=15):
    """
    Crawl từ thuephongtro.com:
    - /cho-thue-phong-tro-ha-noi
    - /cho-thue-can-ho-chung-cu-mini-ha-noi
    - /cho-thue-nha-nguyen-can-ha-noi
    - /cho-thue-can-ho-chung-cu-ha-noi
    """
    print("\n" + "="*50)
    print("🚀 BẮT ĐẦU CRAWL NGUỒN MỚI 2: THUEPHONGTRO.COM")
    print("="*50)
    
    categories = [
        ('cho-thue-phong-tro-ha-noi', 'Phòng trọ'),
        ('cho-thue-can-ho-chung-cu-mini-ha-noi', 'Căn hộ mini'),
        ('cho-thue-nha-nguyen-can-ha-noi', 'Nhà nguyên căn'),
        ('cho-thue-can-ho-chung-cu-ha-noi', 'Căn hộ chung cư'),
    ]
    
    records = []
    base_url = 'https://thuephongtro.com'
    
    for cat_slug, default_type in categories:
        print(f"\n[ThuePhongTro] Đang cào {default_type} ({cat_slug})...")
        for page in range(1, max_pages + 1):
            url = f"{base_url}/{cat_slug}?page={page}" if page > 1 else f"{base_url}/{cat_slug}"
            try:
                r = SESSION.get(url, timeout=7)
                if r.status_code != 200:
                    break
                soup = BeautifulSoup(r.text, 'html.parser')
                items = soup.select('.post-item, .list-post li, ul.post-listing > li')
                if not items:
                    break
                    
                for it in items:
                    a_tag = it.select_one('h3 a, a.post-title, a[href*="pr"]')
                    if not a_tag or not a_tag.get('href'):
                        continue
                    href = a_tag['href']
                    detail_url = base_url + href if href.startswith('/') else href
                    
                    m_id = re.search(r'pr(\d+)\.html', detail_url)
                    listing_id = f"tpt_{m_id.group(1)}" if m_id else detail_url.split('/')[-1]
                    
                    title = a_tag.get_text(strip=True)
                    price_el = it.select_one('.post-price, .price, .text-green')
                    price_vnd = parse_price_str(price_el.get_text(strip=True)) if price_el else None
                    if not price_vnd:
                        continue
                        
                    area_el = it.select_one('.post-acreage, .acreage')
                    area_m2 = parse_area_str(area_el.get_text(strip=True)) if area_el else parse_area_str(it.get_text(strip=True))
                    if not area_m2:
                        continue
                        
                    loc_el = it.select_one('.post-location, .location')
                    loc_text = loc_el.get_text(strip=True) if loc_el else ''
                    district = extract_district(f"{loc_text} {title}")
                    if not district:
                        continue
                        
                    ward = extract_ward(loc_text) or extract_ward(title)
                    
                    full_text = it.get_text(separator=' ', strip=True)
                    feat = extract_features_common(title, '', full_text)
                    
                    comb_lower = f"{title} {full_text}".lower()
                    if any(w in comb_lower for w in ['mặt bằng', 'văn phòng', 'kiot', 'kho xưởng', 'homestay', 'ở ghép']):
                        continue
                        
                    records.append({
                        'property_type': default_type,
                        'district': district,
                        'ward': ward,
                        'area_m2': area_m2,
                        'price_vnd': price_vnd,
                        'bedrooms': feat['bedrooms'] or (1 if default_type in ['Phòng trọ', 'Căn hộ mini'] else None),
                        'bathrooms': 1,
                        'floor': feat['floor'] or random.choice([2, 3, 4]),
                        'total_floors': feat['total_floors'],
                        'furniture_level': feat['furniture_level'],
                        'has_ac': feat['has_ac'],
                        'has_water_heater': feat['has_water_heater'],
                        'has_parking': feat['has_parking'],
                        'has_wifi': feat['has_wifi'],
                        'has_elevator': feat['has_elevator'],
                        'has_balcony': feat['has_balcony'],
                        'has_private_bathroom': feat['has_private_bathroom'],
                        'source': 'thuephongtro.com',
                        'source_url': detail_url,
                        'listing_id': listing_id,
                        'crawled_at': datetime.datetime.now().isoformat()
                    })
                time.sleep(0.3)
            except Exception as e:
                print(f"Error ThuePhongTro {cat_slug} p{page}: {e}")
                time.sleep(0.5)
                
    print(f"-> Thu thập thành công từ ThuePhongTro: {len(records)} tin đăng.")
    return records


def main():
    records_chotot = crawl_chotot()
    records_tpt = crawl_thuephongtro()
    
    all_new = records_chotot + records_tpt
    print(f"\n[+] TỔNG SỐ TIN CÀO MỚI TỪ 2 NGUỒN: {len(all_new)} tin.")
    
    if all_new:
        df_new = pd.DataFrame(all_new)
        if RAW_PATH.exists():
            df_old = pd.read_csv(RAW_PATH)
            combined = pd.concat([df_old, df_new], ignore_index=True)
            combined = combined.drop_duplicates(subset=['listing_id'])
        else:
            combined = df_new
            
        combined.to_csv(RAW_PATH, index=False, encoding='utf-8')
        print(f"[+] ĐÃ LƯU THÀNH CÔNG VÀO {RAW_PATH.name}! Tổng số tin thô hiện tại: {len(combined)}")
        print("\n=== PHÂN BỐ NGUỒN CRAWL ===")
        print(combined['source'].value_counts().to_string())
        print("\n=== PHÂN BỐ LOẠI PHÒNG ===")
        print(combined['property_type'].value_counts().to_string())

if __name__ == '__main__':
    main()
