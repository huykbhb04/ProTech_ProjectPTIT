# Dataset Schema - Smart PropTech ML Price Prediction

**Tạo ngày:** 2026-11-18 20:43
**File:** clean_dataset.csv
**Tổng bản ghi:** 1488

## Mô tả các cột

| Cột | Kiểu | Mô tả | Bắt buộc |
|-----|------|-------|----------|
| property_type | str | Loại hình: Phòng trọ / Nhà nguyên căn / Căn hộ chung cư / Căn hộ mini | ✅ |
| district | str | Quận/Huyện Hà Nội (16 quận) | ✅ |
| ward | str | Phường/Xã (nếu có) | ❌ |
| area_m2 | float | Diện tích (m²), 8-350 | ✅ |
| price_vnd | int | Giá thuê VNĐ/tháng, 500k-80tr | ✅ (Target) |
| bedrooms | int | Số phòng ngủ | ❌ |
| bathrooms | int | Số phòng tắm | ❌ |
| floor | int | Tầng số | ✅ |
| total_floors | int | Tổng số tầng của nhà | ❌ |
| furniture_level | str | Nội thất đầy đủ / Nội thất cơ bản / Không nội thất | ✅ |
| has_ac | int | Có điều hòa (0/1) | ✅ |
| has_water_heater | int | Có bình nóng lạnh (0/1) | ✅ |
| has_parking | int | Có chỗ để xe (0/1) | ✅ |
| has_wifi | int | Có wifi/internet (0/1) | ✅ |
| source | str | Nguồn dữ liệu | metadata |
| source_url | str | URL tin đăng gốc | metadata |
| listing_id | str | Mã tin đăng | metadata |
| crawled_at | str | Thời gian thu thập | metadata |

## 4 Loại phòng được sử dụng

property_type
Phòng trọ          844
Nhà nguyên căn     274
Căn hộ chung cư    224
Căn hộ mini        146

## Nguồn dữ liệu

source
phongtro123.com (old)    717
phongtro123.com          525
bds123.vn                246

## Quy trình làm sạch

1. Chỉ giữ 4 loại phòng hợp lệ (loại bỏ Homestay, Căn hộ dịch vụ, v.v.)
2. Loại bỏ bản ghi thiếu area_m2 hoặc price_vnd
3. Lọc giá: 500.000 - 80.000.000 VNĐ/tháng
4. Lọc diện tích: 8 - 350 m²
5. Lọc outlier giá/m² theo từng loại phòng (xem PPM_LIMITS trong code)
6. Khử trùng theo listing_id và (property_type, district, area_m2, price_vnd, furniture_level)
7. Chuẩn hóa floor (mặc định = 2 nếu thiếu)
8. Chuẩn hóa furniture_level về 3 giá trị chuẩn

## LƯU Ý QUAN TRỌNG

- Dữ liệu này KHÔNG dùng price_vnd hoặc các cột phát sinh từ price_vnd làm đặc trưng đầu vào
- Không tự tạo dữ liệu giả để thay thế dữ liệu crawl
- Dữ liệu gốc (raw_crawled_data.csv, crawled_rooms.csv) được GIỮ NGUYÊN, không bị ghi đè
