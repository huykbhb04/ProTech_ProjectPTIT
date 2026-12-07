import sys
import re
import time
import random
import datetime
from pathlib import Path
from bs4 import BeautifulSoup
import pandas as pd

sys.path.append(r'D:\DA\ProTech_ProjectPTIT-hieu\ai_service\crawler')
from multi_source_crawler import (
    MultiSourceRentalCrawler,
    extract_district,
    parse_price_str,
    parse_area_str,
    extract_ward,
    extract_features_common,
    HEADERS
)

def crawl_more():
    raw_path = r'D:\DA\ProTech_ProjectPTIT-hieu\ai_service\data\raw_crawled_data.csv'
    crawler = MultiSourceRentalCrawler(raw_path)
    base_url_pt = 'https://phongtro123.com'
    base_url_bds = 'https://bds123.vn'

    # phongtro123: pages 15 -> 28
    cats_pt = [
        ('cho-thue-can-ho-chung-cu-ha-noi', 'Căn hộ chung cư'),
        ('cho-thue-nha-nguyen-can-ha-noi', 'Nhà nguyên căn'),
        ('cho-thue-can-ho-chung-cu-mini-ha-noi', 'Căn hộ mini'),
        ('tinh-thanh/ha-noi', 'Phòng trọ')
    ]

    print("=== CRAWLING PHONGTRO123 (pages 15-28) ===")
    for cat_slug, ptype in cats_pt:
        print(f"-> Danh mục: {cat_slug} ({ptype})")
        for page in range(15, 28):
            url = f"{base_url_pt}/{cat_slug}?page={page}"
            try:
                resp = crawler.session.get(url, timeout=10)
                if resp.status_code != 200:
                    break
                soup = BeautifulSoup(resp.text, 'html.parser')
                items = soup.select('ul.post__listing > li')
                if not items:
                    break
                for it in items:
                    a_tag = it.select_one('h3 a, a.line-clamp-2')
                    if not a_tag or not a_tag.get('href'):
                        continue
                    href = a_tag['href']
                    detail_url = base_url_pt + href if href.startswith('/') else href
                    m_id = re.search(r'pr(\d+)\.html', detail_url)
                    listing_id = f"pt123_{m_id.group(1)}" if m_id else detail_url.split('/')[-1]
                    if listing_id in crawler.visited_ids:
                        continue
                    crawler.visited_ids.add(listing_id)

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

                    crawler.records.append({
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
                        'source': 'phongtro123.com',
                        'source_url': detail_url,
                        'listing_id': listing_id,
                        'crawled_at': datetime.datetime.now().isoformat()
                    })
                time.sleep(0.3)
            except Exception as e:
                print(f"Error on {cat_slug} p{page}: {e}")
                time.sleep(0.5)

    # bds123: pages 12 -> 22
    cats_bds = [
        ('cho-thue-can-ho-chung-cu-ha-noi.html', 'Căn hộ chung cư'),
        ('cho-thue-nha-ha-noi.html', 'Nhà nguyên căn'),
        ('cho-thue-phong-tro-nha-tro-ha-noi.html', 'Phòng trọ')
    ]

    print("\n=== CRAWLING BDS123 (pages 12-22) ===")
    for cat_slug, ptype in cats_bds:
        print(f"-> Danh mục: {cat_slug} ({ptype})")
        for page in range(12, 22):
            url = f"{base_url_bds}/{cat_slug}?page={page}"
            try:
                resp = crawler.session.get(url, timeout=10)
                if resp.status_code != 200:
                    break
                soup = BeautifulSoup(resp.text, 'html.parser')
                articles = soup.select('article.post-listing, .post-listing')
                if not articles:
                    break
                for art in articles:
                    a_tag = art.select_one('h3 a, .post-thumb a, a[href*="-pr"]')
                    if not a_tag or not a_tag.get('href'):
                        continue
                    href = a_tag['href']
                    detail_url = base_url_bds + href if href.startswith('/') else href
                    m_id = re.search(r'pr(\d+)\.html', detail_url)
                    listing_id = f"bds123_{m_id.group(1)}" if m_id else detail_url.split('/')[-1]
                    if listing_id in crawler.visited_ids:
                        continue
                    crawler.visited_ids.add(listing_id)

                    title = a_tag.get_text(strip=True)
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

                    loc_el = art.select_one('.line-row-1, .post-location, .location')
                    loc_text = loc_el.get_text(strip=True) if loc_el else ''
                    district = extract_district(f"{loc_text} {title}")
                    if not district:
                        continue

                    full_card_text = art.get_text(separator=' ', strip=True)
                    comb_lower = f"{title} {full_card_text}".lower()
                    if any(w in comb_lower for w in ['mặt bằng', 'văn phòng', 'kiot', 'kho xưởng', 'homestay', 'ở ghép']):
                        continue

                    feat = extract_features_common(title, '', full_card_text)
                    ward = extract_ward(loc_text) or (loc_text.split(',')[0].strip() if 'Phường' in loc_text or 'Xã' in loc_text else '')

                    crawler.records.append({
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
                        'source': 'bds123.vn',
                        'source_url': detail_url,
                        'listing_id': listing_id,
                        'crawled_at': datetime.datetime.now().isoformat()
                    })
                time.sleep(0.3)
            except Exception as e:
                print(f"Error on bds123 {cat_slug} p{page}: {e}")
                time.sleep(0.5)

    print(f"\n[+] Số lượng tin thu thập thêm: {len(crawler.records)}")
    crawler.save()

if __name__ == '__main__':
    crawl_more()
