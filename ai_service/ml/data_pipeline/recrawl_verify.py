"""Bounded verification crawl for quarantined rental listings (stdlib only).

Never treats absent text as an observed negative. Respects robots.txt, fetches
at most N detail URLs per host, and never overwrites existing raw datasets.
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import time
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.robotparser import RobotFileParser

import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from ml.data_pipeline.data_quality import normalize_district

BASE = Path(__file__).resolve().parents[2]
INPUT = BASE / "data" / "quarantine" / "clean_dataset_v6_quarantine.csv"
OUTPUT = BASE / "data" / "processed" / "recrawl_verification_v6.jsonl"
REPORT = BASE / "data" / "reports" / "recrawl_verification_v6_report.json"
HOSTS = {"phongtro123.com", "bds123.vn", "lozido.com"}
USER_AGENT = "MLDataQualityAudit/1.0"
AMENITIES = {
    "has_ac": r"điều\s*hòa|máy\s*lạnh", "has_water_heater": r"bình\s*nóng\s*lạnh|máy\s*nước\s*nóng",
    "has_parking": r"chỗ\s*để\s*xe|chỗ\s*gửi\s*xe|bãi\s*đỗ\s*xe",
    "has_wifi": r"wifi|internet", "has_elevator": r"thang\s*máy",
    "has_balcony": r"ban\s*công|lô\s*gia",
    "has_private_bathroom": r"wc\s*riêng|vệ\s*sinh\s*riêng|khép\s*kín",
    "has_fingerprint": r"khóa\s*vân\s*tay|khóa\s*thẻ\s*từ",
    "has_loft": r"gác\s*xép|gác\s*lửng",
    "free_hours": r"giờ\s*giấc\s*tự\s*do|không\s*chung\s*chủ",
    "has_washing_machine": r"máy\s*giặt", "has_fridge": r"tủ\s*lạnh",
}


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


_OPENER = build_opener(_NoRedirect)


def allowed_url(url):
    parsed = urlparse(str(url))
    return (parsed.scheme == "https" and (parsed.hostname or "").lower() in HOSTS
            and not parsed.username and not parsed.password and not parsed.port)


class _ListingHTML(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.depth = 0
        self.script_depth = 0
        self.ld = False
        self.current_script = []
        self.scripts = []
        self.visible = []

    def handle_starttag(self, tag, attrs):
        if tag == "script":
            self.script_depth += 1
            self.ld = dict(attrs).get("type", "").lower() == "application/ld+json"
            self.current_script = []
        elif tag in {"style", "noscript", "footer", "nav", "header"}:
            self.depth += 1

    def handle_endtag(self, tag):
        if tag == "script" and self.script_depth:
            if self.ld:
                self.scripts.append("".join(self.current_script))
            self.script_depth -= 1
            self.ld = False
        elif tag in {"style", "noscript", "footer", "nav", "header"} and self.depth:
            self.depth -= 1

    def handle_data(self, data):
        if self.script_depth:
            if self.ld:
                self.current_script.append(data)
        elif not self.depth and data.strip():
            self.visible.append(data.strip())


def extract_jsonld(html_parser):
    objects = []
    for script in html_parser.scripts:
        try:
            payload = json.loads(script)
            queue = payload if isinstance(payload, list) else [payload]
            while queue:
                item = queue.pop()
                if isinstance(item, dict):
                    objects.append(item)
                    if isinstance(item.get("@graph"), list):
                        queue.extend(item["@graph"])
                    if isinstance(item.get("mainEntity"), dict):
                        queue.append(item["mainEntity"])
        except (ValueError, TypeError):
            continue
    return objects


def parse_facts(html, expected_district=None):
    parser = _ListingHTML()
    parser.feed(html)
    address_parts = []
    for obj in extract_jsonld(parser):
        address = obj.get("address")
        if isinstance(address, str):
            address_parts.append(address)
        elif isinstance(address, dict):
            address_parts.extend(str(address[key]) for key in ("streetAddress", "addressLocality") if address.get(key))
    address_text = ", ".join(address_parts)
    districts = set()
    for part in re.split(r"[,;]", address_text):
        value = re.sub(r"^(?:quận|huyện|q\.)\s*", "", part.strip(), flags=re.I)
        district = normalize_district(value)
        if district:
            districts.add(district)
    address_district = next(iter(districts)) if len(districts) == 1 else None
    facts = {"district": address_district, "district_source": "structured_address" if address_district else "unverified",
             "ward": None, "ward_source": "unverified", "floor": None, "total_floors": None,
             "amenities": {}}
    if address_district:
        match = re.search(r"(?:phường|xã|thị\s*trấn)\s+([^,;.]{2,40})\s*,\s*(?:quận|huyện)\s+" +
                          re.escape(address_district), address_text, flags=re.I)
        if match:
            facts["ward"] = match.group(1).strip()
            facts["ward_source"] = "structured_address"

    visible = " ".join(parser.visible)[:100_000]
    floor = re.search(r"\b(?:ở\s*)?tầng\s*(\d{1,2})\b", visible, flags=re.I)
    total = re.search(r"\b(?:nhà|tòa|toà|tổng\s*số)\s*(\d{1,2})\s*tầng\b", visible, flags=re.I)
    if floor and 1 <= int(floor.group(1)) <= 100:
        facts["floor"] = int(floor.group(1))
    if total and 1 <= int(total.group(1)) <= 150:
        facts["total_floors"] = int(total.group(1))
    for name, expression in AMENITIES.items():
        yes = re.search(r"(?<!\w)(?:có|trang\s*bị|đầy\s*đủ)\s+(?:[\wÀ-ỹ]+\s+){0,2}(?:" + expression + r")\b", visible, re.I)
        no = re.search(r"(?<!\w)(?:không\s*có|chưa\s*có|không\s*trang\s*bị)\s+(?:[\wÀ-ỹ]+\s+){0,2}(?:" + expression + r")\b", visible, re.I)
        if yes and no and no.start() <= yes.start() < no.end():
            yes = None
        if yes and not no:
            facts["amenities"][name] = {"value": 1, "source": "explicit_positive", "evidence": yes.group(0)[:60]}
        elif no and not yes:
            facts["amenities"][name] = {"value": 0, "source": "explicit_negative", "evidence": no.group(0)[:60]}
        elif yes and no:
            facts["amenities"][name] = {"value": None, "source": "conflict"}
    facts["district_agrees_with_existing"] = (
        address_district == expected_district if address_district and expected_district else None
    )
    return facts


def select_rows(rows, limit_per_host, hosts=HOSTS):
    rows = list(rows)
    selected = []
    priorities = {"unknown_ward": 0, "synthetic_ward": 1, "district_used_as_ward": 2, "unknown_district": 3}
    for host in sorted(hosts):
        candidates = [row for row in rows if allowed_url(row.get("source_url")) and
                      urlparse(row["source_url"]).hostname == host]
        candidates.sort(key=lambda row: (priorities.get(row.get("quality_reason"), 4),
                                         row.get("property_type", ""), row.get("listing_id", "")))
        unique = set()
        for row in candidates:
            if row["source_url"] not in unique and len(unique) < limit_per_host:
                selected.append(row)
                unique.add(row["source_url"])
    return selected


def _get(url, limit, timeout=15):
    request = Request(url, headers={"User-Agent": USER_AGENT, "Accept-Language": "vi-VN,vi;q=0.9"})
    with _OPENER.open(request, timeout=timeout) as response:
        body = response.read(limit + 1)
        if len(body) > limit:
            raise ValueError("response_too_large")
        return body, response.headers.get("Content-Type", ""), response.status


def fetch_robots(host):
    try:
        body, _, status = _get(f"https://{host}/robots.txt", 200_000, 12)
        if status != 200:
            return None
        parser = RobotFileParser()
        parser.parse(body.decode("utf-8", errors="replace").splitlines())
        return parser
    except (HTTPError, URLError, TimeoutError, ValueError):
        return None


def crawl(input_path=INPUT, output_path=OUTPUT, report_path=REPORT, limit_per_host=8, delay=2.5, hosts=HOSTS):
    if output_path.exists() or report_path.exists():
        raise FileExistsError("Output already exists: choose new output paths; never overwrite a crawl")
    with input_path.open(encoding="utf-8", newline="") as handle:
        rows = select_rows(csv.DictReader(handle), limit_per_host, hosts)
    robots = {host: fetch_robots(host) for host in sorted(hosts)}
    counts = {"selected": len(rows), "fetched": 0, "blocked": 0, "unavailable": 0, "rate_limited": 0,
              "recovered_district": 0, "recovered_ward": 0, "recovered_floor": 0,
              "recovered_total_floors": 0, "confirmed_amenities": 0}
    blocked_hosts = set()
    results = []
    last_fetch = {}
    for row in rows:
        url = row["source_url"]
        host = urlparse(url).hostname
        item = {"source": host, "source_url": url, "listing_id": row.get("listing_id"),
                "original_quality_reason": row.get("quality_reason"),
                "fetched_at": datetime.now(timezone.utc).isoformat()}
        if host in blocked_hosts or robots[host] is None or not robots[host].can_fetch(USER_AGENT, url):
            item["status"] = "robots_unavailable_or_disallowed"
            counts["blocked"] += 1
            results.append(item)
            continue
        wait = delay - (time.monotonic() - last_fetch.get(host, -1e6))
        if wait > 0:
            time.sleep(wait)
        try:
            body, content_type, status = _get(url, 1_000_000)
            last_fetch[host] = time.monotonic()
            if status != 200:
                item["status"] = f"http_{status}"
                counts["unavailable"] += 1
            elif "html" not in content_type.lower():
                item["status"] = "non_html"
                counts["unavailable"] += 1
            else:
                item["facts"] = parse_facts(body.decode("utf-8", errors="replace"), row.get("district"))
                item["status"] = "parsed"
                counts["fetched"] += 1
                facts = item["facts"]
                for key in ("district", "ward", "floor", "total_floors"):
                    counts[f"recovered_{key}"] += int(facts[key] is not None)
                counts["confirmed_amenities"] += sum(v["value"] is not None for v in facts["amenities"].values())
        except HTTPError as exc:
            if exc.code in (403, 429):
                blocked_hosts.add(host)
                counts["rate_limited"] += 1
                item["status"] = f"http_{exc.code}_stop_host"
            else:
                counts["unavailable"] += 1
                item["status"] = f"http_{exc.code}"
        except (URLError, TimeoutError, ValueError) as exc:
            item["status"] = "network_or_size_error"
            item["error_type"] = type(exc).__name__
            counts["unavailable"] += 1
        results.append(item)
    output_path.write_text("".join(json.dumps(record, ensure_ascii=False) + "\n" for record in results), encoding="utf-8")
    report = {"input": str(input_path), "output": str(output_path), "limits_per_host": limit_per_host,
              "delay_seconds": delay, "counts": counts, "blocked_hosts": sorted(blocked_hosts),
              "note": "Only explicit evidence is returned; this file does not update the training set."}
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return report


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--input", type=Path, default=INPUT)
    cli.add_argument("--output", type=Path, default=OUTPUT)
    cli.add_argument("--report", type=Path, default=REPORT)
    cli.add_argument("--limit-per-host", type=int, default=8)
    cli.add_argument("--delay", type=float, default=2.5)
    cli.add_argument("--hosts", default=",".join(sorted(HOSTS)), help="Comma-separated allowlisted hosts")
    args = cli.parse_args()
    hosts = set(args.hosts.split(","))
    if not hosts or not hosts.issubset(HOSTS):
        cli.error("hosts must be a nonempty subset of the three allowlisted sources")
    if not 1 <= args.limit_per_host <= 20 or args.delay < 2:
        cli.error("limit-per-host must be 1..20 and delay at least 2 seconds")
    crawl(args.input, args.output, args.report, args.limit_per_host, args.delay, hosts)
