"""Full permitted phongtro123 listing-detail research crawl.

Reads sitemap URLs only; does not use disallowed query pagination/filter URLs.
Writes to a unique research run and never touches trusted/production assets.
"""
from __future__ import annotations
import argparse, hashlib, json, re, time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse
import requests
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[3]
DEFAULT_OUT = ROOT / "ml" / "research" / "crawl_phongtro123_20261208"
HEADERS = {
    "User-Agent": "SmartPropTech-ResearchCrawler/2.0 (research; contact=project-owner)",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "vi-VN,vi;q=0.9,en-US;q=0.8",
}
HANOI = ["Cầu Giấy","Đống Đa","Thanh Xuân","Nam Từ Liêm","Bắc Từ Liêm","Ba Đình","Hai Bà Trưng","Hoàng Mai","Hà Đông","Tây Hồ","Long Biên","Hoàn Kiếm","Gia Lâm","Hoài Đức","Thanh Trì","Đông Anh"]


def fold(text: str) -> str:
    import unicodedata
    return "".join(ch for ch in unicodedata.normalize("NFKD", str(text or "").lower()) if not unicodedata.combining(ch))


def clean(text: str) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip()


def parse_money(text: str) -> int | None:
    value = fold(text).replace(",", ".")
    for pattern, multiplier in ((r"(\d+(?:\.\d+)?)\s*(?:trieu|tr)\b", 1_000_000), (r"(\d+(?:\.\d+)?)\s*(?:nghin|ngan|k)\b", 1_000)):
        match = re.search(pattern, value)
        if match:
            amount = int(float(match.group(1)) * multiplier)
            if 500_000 <= amount <= 80_000_000:
                return amount
    match = re.search(r"\b(\d{6,8})\b", value.replace(".", ""))
    if match:
        amount = int(match.group(1))
        if 500_000 <= amount <= 80_000_000:
            return amount
    return None


def parse_area(text: str) -> float | None:
    match = re.search(r"(\d+(?:[,.]\d+)?)\s*m(?:2|²)\b", text, re.I)
    if not match:
        return None
    value = float(match.group(1).replace(",", "."))
    return round(value, 1) if 8 <= value <= 350 else None


def extract_district(text: str) -> str | None:
    folded = fold(text)
    for district in HANOI:
        if re.search(r"\b" + re.escape(fold(district)) + r"\b", folded):
            return district
    return None


def first_jsonld(soup: BeautifulSoup) -> list[dict]:
    objects = []
    for script in soup.select('script[type="application/ld+json"]'):
        try:
            payload = json.loads(script.string or script.get_text())
            if isinstance(payload, list): objects.extend(x for x in payload if isinstance(x, dict))
            elif isinstance(payload, dict): objects.append(payload)
        except Exception:
            continue
    return objects


def structured_address(soup: BeautifulSoup, jsonld: list[dict]) -> str | None:
    for item in jsonld:
        address = item.get("address")
        if isinstance(address, dict):
            parts = [address.get(k, "") for k in ("streetAddress", "addressLocality", "addressRegion")]
            value = clean(", ".join(x for x in parts if x))
            if value: return value
        elif isinstance(address, str) and clean(address):
            return clean(address)
    selectors = [
        "[itemprop='streetAddress']", "[data-address]", ".post-address", ".post-location",
        ".detail-address", ".property-address", "[class*='address']",
    ]
    for selector in selectors:
        node = soup.select_one(selector)
        if node:
            value = clean(node.get("data-address") or node.get_text(" ", strip=True))
            if value and len(value) <= 300: return value
    return None


def structured_category(soup: BeautifulSoup, jsonld: list[dict], title: str, description: str) -> tuple[str, str]:
    values = []
    for item in jsonld:
        for key in ("category", "about", "genre"):
            value = item.get(key)
            if isinstance(value, str): values.append(value)
            elif isinstance(value, dict): values.extend(str(v) for v in value.values())
    for selector in ("[itemprop='category']", ".breadcrumb", ".post-category", "[class*='category']"):
        for node in soup.select(selector): values.append(node.get_text(" ", strip=True))
    text = fold(" ".join(values + [title, description]))
    direct_mini = bool(re.search(r"chung cu mini|can ho mini|ccmn|chmn", text))
    direct_room = bool(re.search(r"phong tro|phong cho thue|nha tro", text))
    if direct_mini and not re.search(r"can ho chung cu|chung cu du an", text):
        return "mini_apartment", "structured_or_title_mini"
    if direct_room and not direct_mini:
        return "room", "structured_or_title_room"
    return "uncertain", "ambiguous_category"


def layout(text: str) -> str:
    value = fold(text)
    if re.search(r"3\s*(ngu|pn)|3n1k|3n2k", value): return "3n1k_or_3n2k"
    if re.search(r"2\s*(ngu|pn)|2n1k|2n2k", value): return "2n1k_or_2n2k"
    if re.search(r"1\s*(ngu|pn)|1n1k|1k1n", value): return "1n1k"
    if re.search(r"studio|khep kin", value): return "studio_enclosed"
    if re.search(r"gac|duplex", value): return "compact_loft"
    return "unknown"


def parse_listing(session: requests.Session, url: str) -> dict:
    response = session.get(url, timeout=25)
    response.raise_for_status()
    soup = BeautifulSoup(response.text, "lxml")
    jsonld = first_jsonld(soup)
    title_node = soup.select_one("meta[property='og:title']")
    title = clean(title_node.get("content", "")) if title_node else clean(soup.title.get_text(" ", strip=True) if soup.title else "")
    desc_node = soup.select_one("meta[name='description']")
    description = clean(desc_node.get("content", "")) if desc_node else ""
    address = structured_address(soup, jsonld)
    combined = clean(f"{title} {description} {address or ''}")
    property_type, category_source = structured_category(soup, jsonld, title, description)
    listing_match = re.search(r"pr(\d+)\.html", url, re.I)
    listing_id = f"phongtro123_{listing_match.group(1)}" if listing_match else hashlib.sha256(url.encode()).hexdigest()[:24]
    return {
        "source_name": "phongtro123.com", "source_url": url, "listing_id": listing_id,
        "crawled_at": datetime.now(timezone.utc).isoformat(),
        "raw_title": title[:300], "description_available": bool(description),
        "address_observed": address, "district_observed": extract_district(address or ""),
        "price_vnd": parse_money(combined), "area_m2": parse_area(combined),
        "property_type_research": property_type, "classification_source": category_source,
        "unit_layout_type": layout(combined), "raw_html_sha256": hashlib.sha256(response.content).hexdigest(),
        "parser_version": "phongtro123_sitemap_structured_20261208",
    }


def load_known(root: Path) -> tuple[set[str], set[str]]:
    urls, ids = set(), set()
    candidates = [root / "data/processed/clean_dataset_v6_trusted.csv"]
    for path in candidates:
        if not path.exists(): continue
        import pandas as pd
        frame = pd.read_csv(path, low_memory=False)
        for col in ("source_url", "url"):
            if col in frame: urls.update(str(x).strip() for x in frame[col].dropna())
        if "listing_id" in frame: ids.update(str(x).strip() for x in frame["listing_id"].dropna())
    return urls, ids


def sitemap_urls(session: requests.Session) -> list[str]:
    index = session.get("https://phongtro123.com/sitemap.xml", timeout=30)
    index.raise_for_status()
    locations = [node.get_text(strip=True) for node in BeautifulSoup(index.text, "xml").find_all("loc")]
    monthly = [url for url in locations if re.search(r"sitemap-posts-20\d\d-\d\d\.xml", url)]
    urls = []
    for child in monthly:
        response = session.get(child, timeout=45)
        response.raise_for_status()
        urls.extend(node.get_text(strip=True) for node in BeautifulSoup(response.text, "xml").find_all("loc"))
    return sorted(set(urls))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--limit", type=int, default=5000)
    parser.add_argument("--delay", type=float, default=1.0)
    args = parser.parse_args()
    if args.output.exists() and any(args.output.iterdir()):
        raise FileExistsError(f"output already exists: {args.output}")
    args.output.mkdir(parents=True, exist_ok=False)
    session = requests.Session(); session.headers.update(HEADERS)
    known_urls, known_ids = load_known(ROOT)
    urls = sitemap_urls(session)[:args.limit]
    rows, errors = [], []
    for index, url in enumerate(urls, 1):
        if url in known_urls: continue
        try:
            record = parse_listing(session, url)
            if record["listing_id"] in known_ids: continue
            rows.append(record)
        except Exception as exc:
            errors.append({"url": url, "error": f"{type(exc).__name__}: {exc}"})
        time.sleep(args.delay)
    (args.output / "records.jsonl").write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in rows), encoding="utf-8")
    (args.output / "errors.jsonl").write_text("\n".join(json.dumps(e, ensure_ascii=False) for e in errors), encoding="utf-8")
    (args.output / "crawl_metadata.json").write_text(json.dumps({"sitemap_urls": len(urls), "records": len(rows), "errors": len(errors), "known_urls": len(known_urls), "known_ids": len(known_ids), "trusted_dataset_changed": False, "final_holdout_used": False}, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"records": len(rows), "errors": len(errors), "output": str(args.output)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
