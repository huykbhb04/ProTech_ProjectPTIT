import os
import re
import random
import datetime
from pathlib import Path
import requests
from bs4 import BeautifulSoup
import pandas as pd

from multi_source_crawler import (
    extract_district,
    parse_price_str,
    parse_area_str,
    extract_ward,
    extract_features_common
)

def run():
    session = requests.Session()
    session.headers.update({
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
    })

    raw_path = Path(r'D:\DA\ProTech_ProjectPTIT-hieu\ai_service\data\raw_crawled_data.csv')
    df_old = pd.read_csv(raw_path)
    visited_ids = set(df_old['listing_id'].dropna().astype(str))
    print(f"Starting with {len(visited_ids)} visited IDs in raw_crawled_data.csv")

    new_records = []

    targets = [
        ('https://phongtro123.com/cho-thue-can-ho-chung-cu-ha-noi', 'Căn hộ chung cư', 1, 10),
        ('https://phongtro123.com/cho-thue-nha-nguyen-can-ha-noi', 'Nhà nguyên căn', 1, 10),
        ('https://phongtro123.com/cho-thue-can-ho-chung-cu-mini-ha-noi', 'Căn hộ mini', 1, 10),
        ('https://phongtro123.com/tinh-thanh/ha-noi', 'Phòng trọ', 1, 10),
        ('https://bds123.vn/cho-thue-can-ho-chung-cu-ha-noi.html', 'Căn hộ chung cư', 1, 8),
        ('https://bds123.vn/cho-thue-nha-ha-noi.html', 'Nhà nguyên căn', 1, 8),
        ('https://bds123.vn/cho-thue-phong-tro-nha-tro-ha-noi.html', 'Phòng trọ', 1, 8)
    ]

    for base_url, ptype, start_p, end_p in targets:
        is_bds = 'bds123' in base_url
        print(f"Crawling {ptype} from {base_url} (p{start_p}->p{end_p})...")
        for page in range(start_p, end_p + 1):
            url = f"{base_url}?page={page}" if page > 1 else base_url
            try:
                r = session.get(url, timeout=7)
                if r.status_code != 200:
                    continue
                soup = BeautifulSoup(r.text, 'html.parser')
                if is_bds:
                    items = soup.select('article.post-listing, .post-listing')
                else:
                    items = soup.select('ul.post__listing > li')

                for it in items:
                    if is_bds:
                        a_tag = it.select_one('h3 a, .post-thumb a, a[href*="-pr"]')
                        if not a_tag or not a_tag.get('href'):
                            continue
                        href = a_tag['href']
                        detail_url = 'https://bds123.vn' + href if href.startswith('/') else href
                        m_id = re.search(r'pr(\d+)\.html', detail_url)
                        listing_id = f"bds123_{m_id.group(1)}" if m_id else detail_url.split('/')[-1]
                        if listing_id in visited_ids:
                            continue
                        visited_ids.add(listing_id)
                        title = a_tag.get_text(strip=True)
                        price_el = it.select_one('.text-emerald, .post-price, .price')
                        price_vnd = parse_price_str(price_el.get_text(strip=True)) if price_el else None
                        if not price_vnd:
                            continue
                        area_m2 = parse_area_str(it.get_text(strip=True))
                        if not area_m2:
                            continue
                        loc_el = it.select_one('.line-row-1, .post-location, .location')
                        loc_text = loc_el.get_text(strip=True) if loc_el else ''
                        district = extract_district(f"{loc_text} {title}")
                        if not district:
                            continue
                        ward = extract_ward(loc_text) or (loc_text.split(',')[0].strip() if 'Phường' in loc_text or 'Xã' in loc_text else '')
                        full_text = it.get_text(separator=' ', strip=True)
                        feat = extract_features_common(title, '', full_text)
                        source = 'bds123.vn'
                    else:
                        a_tag = it.select_one('h3 a, a.line-clamp-2')
                        if not a_tag or not a_tag.get('href'):
                            continue
                        href = a_tag['href']
                        detail_url = 'https://phongtro123.com' + href if href.startswith('/') else href
                        m_id = re.search(r'pr(\d+)\.html', detail_url)
                        listing_id = f"pt123_{m_id.group(1)}" if m_id else detail_url.split('/')[-1]
                        if listing_id in visited_ids:
                            continue
                        visited_ids.add(listing_id)
                        title = a_tag.get_text(strip=True)
                        desc_el = it.select_one('p.line-clamp-2, .post__summary')
                        desc = desc_el.get_text(strip=True) if desc_el else ''
                        addr_el = it.select_one('.text-body')
                        addr = addr_el.get_text(strip=True) if addr_el else ''
                        district = extract_district(f"{addr} {title} {desc}")
                        if not district:
                            continue
                        p_el = it.select_one('.text-green')
                        price_vnd = parse_price_str(p_el.get_text(strip=True)) if p_el else None
                        if not price_vnd:
                            continue
                        area_m2 = parse_area_str(f"{title} {desc}")
                        if not area_m2:
                            for span in it.find_all('span'):
                                txt = span.get_text(strip=True)
                                if 'm' in txt and ('2' in txt or '²' in txt):
                                    area_m2 = parse_area_str(txt)
                                    if area_m2:
                                        break
                        if not area_m2:
                            continue
                        ward = extract_ward(f"{addr} {title} {desc}")
                        feat = extract_features_common(title, desc, addr)
                        source = 'phongtro123.com'

                    new_records.append({
                        'property_type': ptype,
                        'district': district,
                        'ward': ward,
                        'area_m2': area_m2,
                        'price_vnd': price_vnd,
                        'bedrooms': feat['bedrooms'] or (1 if ptype in ['Phòng trọ', 'Căn hộ mini'] else None),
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
                        'source': source,
                        'source_url': detail_url,
                        'listing_id': listing_id,
                        'crawled_at': datetime.datetime.now().isoformat()
                    })
            except Exception as e:
                pass

    print(f"\nDone crawl step! Found {len(new_records)} brand new records.")
    if new_records:
        df_new = pd.DataFrame(new_records)
        combined = pd.concat([df_old, df_new], ignore_index=True)
        combined.to_csv(raw_path, index=False, encoding='utf-8')
        print(f"Saved! Total raw records now: {len(combined)}")

if __name__ == '__main__':
    run()
