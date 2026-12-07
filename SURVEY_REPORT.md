# SURVEY REPORT — Smart PropTech Codebase Mapping
> Generated: 2026-11-19 | Surveyor: AI Agent  
> Project: `D:\DA\ProTech_ProjectPTIT-hieu`

---

## A. BẢNG DATABASE SCHEMA

### A1. Bảng `buildings`
| Column | Type | Nullable | Ghi chú |
|---|---|---|---|
| building_id | INT AUTO_INCREMENT PK | NOT NULL | |
| landlord_id | INT (FK → users) | NOT NULL | |
| name | VARCHAR(100) | NOT NULL | |
| address_full | TEXT | NOT NULL | |
| coordinates | JSON | NULL | `{lat, lng}` |
| security_rating | INT (1-10) | NULL | |
| flood_risk | ENUM('none','low','high') | NULL | DEFAULT 'none' |
| type | VARCHAR(50) | NULL | DEFAULT 'apartment' — room/apartment/mini_apartment/house |
| description | TEXT | NULL | |
| total_floors | INT | NULL | DEFAULT 1 |

### A2. Bảng `rooms`
| Column | Type | Nullable | Ghi chú |
|---|---|---|---|
| room_id | INT AUTO_INCREMENT PK | NOT NULL | |
| building_id | INT (FK → buildings) | NOT NULL | |
| room_number | VARCHAR(10) | NOT NULL | |
| area | FLOAT | NOT NULL | m² |
| base_price | DECIMAL(12,2) | NOT NULL | Giá niêm yết của phòng |
| status | ENUM('available','occupied','maintenance','deposited') | NOT NULL | DEFAULT 'available' |
| virtual_tour_url | VARCHAR(255) | NULL | |
| health_score | INT | NULL | DEFAULT 100 |
| floor | INT | NULL | DEFAULT 1 |
| description | TEXT | NULL | |
| amenities | JSON | NULL | Object các tiện ích (fridge, air_conditioner, washing_machine, television, bed, wardrobe, table...) |
| images | JSON | NULL | Mảng URL ảnh |
| electricity_price | DECIMAL | NULL | Thêm bởi migration (đ/kWh, default 3500) |
| water_price | DECIMAL | NULL | Thêm bởi migration (đ/m³, default 15000) |
| service_price | DECIMAL | NULL | Thêm bởi migration |

> **Lưu ý**: `electricity_price`, `water_price`, `service_price` trong rooms **không có trong init_schema.sql** nhưng được dùng trong code (seed + model). Chúng được thêm bằng migration script không có file SQL chính thức.

### A3. Bảng `room_listings`
| Column | Type | Nullable | Ghi chú |
|---|---|---|---|
| listing_id | INT AUTO_INCREMENT PK | NOT NULL | |
| room_id | INT (FK → rooms) | NOT NULL | |
| title | VARCHAR(255) | NOT NULL | |
| description | TEXT | NULL | |
| rent_price | DECIMAL(12,2) | NULL | |
| deposit_amount | DECIMAL(12,2) | NULL | |
| status | ENUM('active','paused','closed','hidden') | NOT NULL | DEFAULT 'active' |
| is_featured | BOOLEAN | NULL | DEFAULT FALSE |
| views | INT | NULL | DEFAULT 0 |
| created_at | DATETIME | NULL | DEFAULT CURRENT_TIMESTAMP |
| updated_at | DATETIME | NULL | DEFAULT CURRENT_TIMESTAMP ON UPDATE |
| category_id | INT (FK → categories) | NULL | Thêm sau init |
| electricity_price | DECIMAL | NULL | Thêm sau init (đ/kWh) |
| water_price | DECIMAL | NULL | Thêm sau init (đ/m³) |
| service_price | DECIMAL | NULL | Thêm sau init |
| amenities | JSON | NULL | Thêm sau init |
| max_occupants | INT | NULL | DEFAULT 1 |
| allow_pets | TINYINT(1) | NULL | DEFAULT 0 |
| expires_at | DATETIME | NULL | |
| premium_service_id | INT | NULL | |
| premium_until | DATETIME | NULL | |
| status_reason | VARCHAR(255) | NULL | Thêm bởi create_report_system.sql |
| package_id | INT | NULL | |

### A4. Bảng `contracts`
| Column | Type | Nullable | Ghi chú |
|---|---|---|---|
| contract_id | INT AUTO_INCREMENT PK | NOT NULL | |
| booking_id | INT | NULL | |
| tenant_id | INT (FK → users) | NOT NULL | |
| room_id | INT (FK → rooms) | NOT NULL | |
| start_date | DATE | NOT NULL | |
| end_date | DATE | NOT NULL | |
| deposit_amount | DECIMAL(12,2) | NULL | |
| monthly_price | DECIMAL(12,2) | NULL | |
| contract_pdf_url / contract_content | VARCHAR/JSON | NULL | |
| status | ENUM('draft','active','expired','terminated','cancelled','signed_by_tenant') | NULL | |
| tenant_cccd_front_url | VARCHAR(255) | NULL | |
| tenant_cccd_back_url | VARCHAR(255) | NULL | |
| landlord_cccd_front_url | VARCHAR(255) | NULL | |
| landlord_cccd_back_url | VARCHAR(255) | NULL | |
| tenant_full_name | VARCHAR | NULL | |
| tenant_id_number | VARCHAR | NULL | |
| tenant_dob | DATE | NULL | |
| tenant_address | TEXT | NULL | |
| tenant_signed_at | DATETIME | NULL | |
| landlord_signed_at | DATETIME | NULL | |
| terms_accepted | BOOLEAN | NULL | |
| handover_electricity_index | INT | NULL | |
| handover_water_index | INT | NULL | |
| handover_date | DATETIME | NULL | |
| service_commitments | JSON | NULL | |
| additional_services | JSON | NULL | |

### A5. Bảng `bookings`
| Column | Type | Nullable | Ghi chú |
|---|---|---|---|
| booking_id | INT AUTO_INCREMENT PK | NOT NULL | |
| room_id | INT (FK → rooms) | NOT NULL | |
| tenant_id | INT (FK → users) | NOT NULL | |
| booking_date | DATE | NOT NULL | |
| booking_time | TIME | NOT NULL | |
| status | ENUM('pending','confirmed','rejected','cancelled','renting','deposited','terminated') | NOT NULL | |
| type | ENUM | NULL | (reservation, viewing…) |
| deposit_amount | DECIMAL(12,2) | NULL | DEFAULT 0 |
| lead_person_name | VARCHAR(100) | NULL | |
| lead_person_phone | VARCHAR(15) | NULL | |
| created_at | DATETIME | NULL | |

---

## B. BẢNG MAPPING

> **Quy ước**: ✅ Dùng được trực tiếp | ⚠️ Cần chuẩn hóa/transform | ❌ Hiện thiếu, cần thêm

### Form đăng tin (Listing Form) → DB Column → ML Feature

| Form Field (UI) | DB Column (rooms / room_listings) | ML Feature (price_api) | Trạng thái | Ghi chú |
|---|---|---|---|---|
| Tiêu đề tin | `room_listings.title` | — | ✅ | Có sẵn |
| Mô tả chi tiết | `room_listings.description` | — | ✅ | Có sẵn |
| Giá thuê | `room_listings.rent_price` | `predicted_price_vnd` (output) | ✅ | Có sẵn — ML output gợi ý |
| Tiền cọc | `room_listings.deposit_amount` | — | ✅ | Có sẵn |
| Giá điện | `room_listings.electricity_price` | ❌ Không dùng trong ML | ✅ | Có sẵn trong DB và form |
| Giá nước | `room_listings.water_price` | ❌ Không dùng trong ML | ✅ | Có sẵn trong DB và form |
| Phí dịch vụ | `room_listings.service_price` | — | ✅ | Có sẵn |
| **Loại phòng** | `buildings.type` (read-only từ building) | `property_type` (categorical) | ⚠️ | Type lấy từ building, không lưu trực tiếp vào listing. Cần map: 'apartment'→'Căn hộ chung cư', 'mini_apartment'→'Căn hộ mini', 'house'→'Nhà nguyên căn', 'room'→'Phòng trọ' |
| **Quận/Huyện** | `buildings.address_full` (text, parse từ địa chỉ) | `district` (categorical) | ⚠️ | Không có cột riêng, widget AI parse từ address_full. Cần thêm cột `district` vào buildings HOẶC parse chính xác hơn |
| **Phường/Xã** | ❌ Không có | — | ❌ | Thiếu hoàn toàn |
| **Mức nội thất** | `room_listings.amenities` (JSON, infer) | `furniture_level` (categorical) | ⚠️ | Widget AI infer từ amenities JSON. Không có cột `furniture_level` riêng trong DB. Cần thêm |
| **Diện tích** | `rooms.area` | `area_m2` (numerical) | ✅ | Đã có, truyền vào widget từ room.area |
| **Tầng** | `rooms.floor` | `floor` (numerical) | ✅ | Đã có |
| **Điều hòa** | `rooms.amenities['air_conditioner']` (JSON key) | `has_ac` (0/1) | ⚠️ | Lưu dạng JSON, widget infer. Không có cột boolean riêng |
| **Bình nóng lạnh** | `rooms.amenities` (không có key chuẩn) | `has_water_heater` (0/1) | ⚠️ | Không có key `water_heater` trong AMENITIES_LIST hiện tại |
| **Chỗ để xe** | `rooms.amenities` (không có key chuẩn) | `has_parking` (0/1) | ⚠️ | Không có key `parking` trong AMENITIES_LIST hiện tại |
| **Wifi** | `rooms.amenities` (không có key chuẩn) | `has_wifi` (0/1) | ⚠️ | Không có key `wifi` trong AMENITIES_LIST hiện tại |
| **Số người tối đa** | `room_listings.max_occupants` | `max_occupants` (numerical) | ✅ | Có trong DB listing nhưng không có input field trong form UI |
| **Ban công** | ❌ Không có | — | ❌ | Thiếu |
| **WC riêng** | ❌ Không có | — | ❌ | Thiếu |
| **Thang máy** | ❌ Không có | — | ❌ | Thiếu |
| **Phòng ngủ** | ❌ Không có | — | ❌ | Thiếu |
| **Phòng tắm** | ❌ Không có | — | ❌ | Thiếu |
| **Tổng số tầng tòa nhà** | `buildings.total_floors` | — | ✅ | Đã có trong DB buildings nhưng không expose trong form đăng tin |
| **Nuôi thú cưng** | `room_listings.allow_pets` | — | ✅ | Có trong DB nhưng không có UI input |

---

## C. DANH SÁCH FIELD HIỆN CÓ TRONG FORM ĐĂNG TIN

### C1. Form thêm phòng mới (`BuildingDetail.jsx` — Modal "Thêm Phòng Mới")
| Field | Input Type | Required | Ghi chú |
|---|---|---|---|
| Số phòng (roomNumber) | text | ✅ | |
| Tầng (floor) | number | ✅ | |
| Diện tích (area) | number | ✅ | m² |
| Giá thuê tháng (basePrice) | number | ✅ | Giá gốc lưu vào rooms.base_price |
| Giá điện (electricityPrice) | number | ✅ | đ/kWh |
| Giá nước (waterPrice) | number | ✅ | đ/m³ |
| Phí dịch vụ (servicePrice) | number | ✅ | đ/tháng |
| Tiện ích (amenities) | toggle badges | ✅ | Chọn từ: Tủ lạnh, Điều hòa, Máy giặt, Tivi, Giường, Tủ quần áo, Bàn |
| Ảnh phòng (images) | file upload | ✅ | Tối thiểu 3 ảnh |
| AI Price Widget | — | — | Gợi ý giá tự động |

### C2. Form đăng/sửa tin (`EditListing.jsx` và `BuildingDetail.jsx → RoomListingTab`)
| Field | Input Type | Required | Ghi chú |
|---|---|---|---|
| Tiêu đề (title) | text | ✅ | |
| Mô tả (description) | textarea | ✅ | Có AI viết mô tả |
| Giá thuê (rent_price) | number | ✅ | |
| Tiền cọc (deposit_amount) | number | — | |
| Giá điện (electricity_price) | number | ✅ | |
| Giá nước (water_price) | number | ✅ | |
| Phí dịch vụ (service_price) | number | — | |
| Tiện ích (amenities) | toggle badges | — | Lấy từ dữ liệu phòng |
| AI Price Widget | — | — | Gợi ý giá tự động |

**Thông tin hiển thị từ room (read-only, không phải input):**
- Diện tích, tầng, giá gốc, loại phòng (building.type), địa chỉ

---

## D. DANH SÁCH FIELD THIẾU (theo yêu cầu nâng cấp)

Yêu cầu: `property_type, district, ward, furniture_level, area_m2, floor, bedrooms, bathrooms, total_floors, max_occupants, has_ac, has_water_heater, has_parking, has_wifi, has_elevator, has_balcony, has_private_bathroom, electricity_price, water_price`

| Field yêu cầu | Hiện trạng | Mức độ thiếu | Cần làm |
|---|---|---|---|
| `property_type` | Lấy từ `buildings.type`, không có trong form/listing | ⚠️ Có nhưng thiếu cột | Thêm cột `property_type` vào `room_listings` HOẶC dùng buildings.type (cần map chuẩn) |
| `district` | Parse từ address_full bằng AI widget, không lưu DB | ⚠️ Parse không ổn định | Thêm cột `district` vào `buildings` hoặc `room_listings` |
| `ward` | ❌ Hoàn toàn không có | ❌ Thiếu hoàn toàn | Thêm cột `ward` vào `buildings` và field trong form tạo tòa nhà |
| `furniture_level` | ❌ Không có cột, AI infer từ amenities | ❌ Thiếu cột DB | Thêm cột `furniture_level` ENUM vào `room_listings` + select field UI |
| `area_m2` | ✅ `rooms.area` — đã có | ✅ OK | — |
| `floor` | ✅ `rooms.floor` — đã có | ✅ OK | — |
| `bedrooms` | ❌ Không có | ❌ Thiếu hoàn toàn | Thêm cột `bedrooms` INT vào `rooms` + field trong form thêm phòng |
| `bathrooms` | ❌ Không có | ❌ Thiếu hoàn toàn | Thêm cột `bathrooms` INT vào `rooms` + field trong form thêm phòng |
| `total_floors` | ✅ `buildings.total_floors` — đã có | ⚠️ Có trong DB nhưng không dùng trong listing | Expose trong form/listing |
| `max_occupants` | ✅ `room_listings.max_occupants` — đã có | ⚠️ Không có UI input | Thêm input field vào form đăng tin |
| `has_ac` | ⚠️ `rooms.amenities['air_conditioner']` (JSON) | ⚠️ Không có cột boolean | Thêm cột `has_ac` TINYINT(1) vào `rooms` HOẶC standardize amenities key |
| `has_water_heater` | ❌ Không có key `water_heater` trong AMENITIES_LIST | ❌ Thiếu | Thêm key `water_heater` vào AMENITIES_LIST + cột DB |
| `has_parking` | ❌ Không có key `parking` trong AMENITIES_LIST | ❌ Thiếu | Thêm key `parking` vào AMENITIES_LIST + cột DB |
| `has_wifi` | ❌ Không có key `wifi` trong AMENITIES_LIST | ❌ Thiếu | Thêm key `wifi` vào AMENITIES_LIST + cột DB |
| `has_elevator` | ❌ Không có | ❌ Thiếu hoàn toàn | Thêm cột `has_elevator` TINYINT(1) vào `buildings` + field UI |
| `has_balcony` | ❌ Không có | ❌ Thiếu hoàn toàn | Thêm cột `has_balcony` TINYINT(1) vào `rooms` + toggle UI |
| `has_private_bathroom` | ❌ Không có | ❌ Thiếu hoàn toàn | Thêm cột `has_private_bathroom` TINYINT(1) vào `rooms` + toggle UI |
| `electricity_price` | ✅ Có trong `rooms` và `room_listings` | ✅ OK | Có sẵn, truyền vào ML là optional |
| `water_price` | ✅ Có trong `rooms` và `room_listings` | ✅ OK | Có sẵn, truyền vào ML là optional |

### Tổng kết:
- ✅ **Đầy đủ**: `area_m2`, `floor`, `electricity_price`, `water_price`
- ⚠️ **Có nhưng cần chuẩn hóa**: `property_type`, `district`, `max_occupants`, `has_ac`, `total_floors`, `furniture_level`
- ❌ **Thiếu hoàn toàn**: `ward`, `bedrooms`, `bathrooms`, `has_water_heater`, `has_parking`, `has_wifi`, `has_elevator`, `has_balcony`, `has_private_bathroom`

---

## E. FILE LIST — Danh sách files cần chỉnh sửa

### E1. DATABASE MIGRATIONS (SQL mới)
| File cần tạo | Lý do |
|---|---|
| `server/database/upgrade_room_features.sql` | Thêm cột `bedrooms`, `bathrooms`, `has_ac`, `has_water_heater`, `has_parking`, `has_wifi`, `has_balcony`, `has_private_bathroom` vào `rooms` |
| `server/database/upgrade_building_features.sql` | Thêm cột `district`, `ward`, `has_elevator` vào `buildings` |
| `server/database/upgrade_listing_features.sql` | Thêm cột `furniture_level`, `property_type` vào `room_listings` |

### E2. BACKEND — Models
| File | Lý do |
|---|---|
| `server/src/models/propertyModel.js` | Cập nhật `createRoom()` và `updateRoom()` để nhận các field mới (`bedrooms`, `bathrooms`, `has_ac`, `has_water_heater`, `has_parking`, `has_wifi`, `has_balcony`, `has_private_bathroom`) |
| `server/src/models/listingModel.js` | Cập nhật `create()` và `update()` để nhận `furniture_level`, `property_type` |

### E3. BACKEND — Controllers
| File | Lý do |
|---|---|
| `server/src/controllers/propertyController.js` | Cập nhật `createRoom()` controller để xử lý field mới từ request body |
| `server/src/controllers/listingController.js` | Cập nhật `createListing()` nếu cần nhận `property_type`, `furniture_level` |

### E4. FRONTEND — Forms
| File | Lý do |
|---|---|
| `client/src/pages/landlord/BuildingDetail.jsx` | Thêm input fields: `bedrooms`, `bathrooms`, `has_water_heater`, `has_parking`, `has_wifi`, `has_balcony`, `has_private_bathroom`, `has_elevator` vào form "Thêm Phòng Mới". Cập nhật `newRoom` state và AMENITIES_LIST |
| `client/src/pages/landlord/EditListing.jsx` | Thêm select field `furniture_level`, thêm input `max_occupants`, thêm property type display |
| `client/src/pages/landlord/PropertyList.jsx` | (Kiểm tra) Có thể cần cập nhật form tạo tòa nhà để có `district`, `ward` |

### E5. AI SERVICE
| File | Lý do |
|---|---|
| `ai_service/price_api.py` | Cân nhắc thêm `bedrooms`, `bathrooms`, `has_balcony`, `has_private_bathroom`, `has_elevator` vào `PricePredictRequest` nếu retrain model |
| `ai_service/ml/train_3models.py` | Thêm features mới vào `NUMERICAL_FEATURES` / `CATEGORICAL_FEATURES` nếu dataset có |

### E6. AI WIDGET
| File | Lý do |
|---|---|
| `client/src/components/ai/AiPriceSuggestionWidget.jsx` | Cập nhật `parseRoomFeatures()` để đọc các field mới từ DB (has_water_heater, has_parking, has_wifi từ cột boolean thay vì infer từ text). Thêm `district` nếu đã lưu DB |

### E7. SERVICES (Optional)
| File | Lý do |
|---|---|
| `client/src/services/propertyService.js` | Có thể cần cập nhật API calls để gửi field mới |
| `client/src/features/properties/propertySlice.js` | Cập nhật Redux slice nếu state shape thay đổi |

---

## F. SƠ ĐỒ LUỒNG ĐĂNG TIN HIỆN TẠI

```
Landlord tạo tòa nhà (buildings):
  → name, address_full, type, total_floors, coordinates

Landlord thêm phòng (rooms):
  → building_id, room_number, floor, area, base_price
  → electricity_price, water_price, service_price
  → amenities (JSON: fridge, air_conditioner, washing_machine, television, bed, wardrobe, table)
  → images (JSON array)

Landlord đăng tin (room_listings):
  → room_id, title, description
  → rent_price, deposit_amount
  → electricity_price, water_price, service_price
  → amenities (copy từ room)
  → max_occupants, allow_pets

AI Widget gợi ý giá (gọi POST /predict-price):
  → Đọc: address_full → parse district
  → Đọc: rooms.area → area_m2
  → Đọc: rooms.floor → floor
  → Đọc: buildings.type → room_type (cần map)
  → Đọc: rooms.amenities → has_ac, has_water_heater, has_parking, has_wifi (infer từ text)
  → Infer: furniture_level từ amenities
  → Infer: max_occupants từ area
```

---

*Báo cáo này bao phủ toàn bộ codebase đến ngày 2026-11-19. Cần verify thêm bằng DESCRIBE query trực tiếp vào DB production để xác nhận chính xác các cột migration đã được áp dụng chưa.*
