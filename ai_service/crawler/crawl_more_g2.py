"""
Crawl bổ sung dữ liệu cho Nhóm 2 (Nhà nguyên căn & Căn hộ chung cư) từ phongtro123.com & bds123.vn.
- Tự động bỏ qua listing_id đã có trong raw_crawled_v5.csv.
- Làm giàu thêm các bản ghi G2 cũ đang bị thiếu raw_title (nếu có source_url).
"""

import shutil
import sys
from pathlib import Path

import pandas as pd

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

sys.path.insert(0, str(Path(__file__).resolve().parent))
from crawl_v5_complete import CompleteV5Crawler, DATA_DIR, RAW_V5_PATH


def main():
    backup_path = DATA_DIR / "raw_crawled_v5_backup_before_g2_crawl.csv"
    if RAW_V5_PATH.exists() and not backup_path.exists():
        shutil.copy2(RAW_V5_PATH, backup_path)
        print(f"[Backup] Đã sao lưu -> {backup_path.name}", flush=True)

    crawler = CompleteV5Crawler(RAW_V5_PATH)
    # Crawl mở rộng trang sâu hơn cho Nhà nguyên căn & Căn hộ chung cư
    crawler.collect_phongtro123("cho-thue-can-ho-chung-cu-ha-noi", "Căn hộ chung cư", max_pages=90)
    crawler.collect_bds123("cho-thue-can-ho-chung-cu-ha-noi.html", "Căn hộ chung cư", max_pages=80)
    crawler.collect_phongtro123("cho-thue-nha-nguyen-can-ha-noi", "Nhà nguyên căn", max_pages=90)
    crawler.collect_bds123("cho-thue-nha-ha-noi.html", "Nhà nguyên căn", max_pages=80)

    print(f"[Crawl G2] Tổng ứng viên mới tìm thấy: {len(crawler.candidates)}", flush=True)
    if crawler.candidates:
        crawler.enrich_and_save(max_workers=16)
    else:
        print("[Crawl G2] Không có tin mới nào ngoài danh sách đã crawl.", flush=True)


if __name__ == "__main__":
    main()
