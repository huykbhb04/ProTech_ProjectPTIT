# Giải thích Hệ thống Đặc trưng (Features): V5.5 Production vs V6 Research

**Dự án:** Smart PropTech — Hệ thống gợi ý giá thuê bất động sản tại Hà Nội  
**Mục đích tài liệu:** Giải thích rõ ràng, dễ hiểu toàn bộ đặc trưng đầu vào (features) mà mô hình **V5.5 (đang chạy thực tế)** và **V6 (đang nghiên cứu)** thực sự sử dụng để dự đoán giá thuê.  
**Lưu ý:** Mọi thông tin dưới đây được đối chiếu trực tiếp từ mã nguồn (`api/price_api.py`, `ml/features/v6_contract.py`, `ml/features/v6_builder.py`, `ml/features/v6_builder_v3_1.py`), dataset `data/processed/clean_dataset_v6_trusted.csv` và metadata của các file `.pkl` thực tế.

---

## 1. Tổng quan V5.5 (Production hiện tại)

- **Trạng thái:** Đang chạy thực tế (production) trong `api/price_api.py`.
- **Kiến trúc:** Chia làm **4 mô hình riêng** cho 4 loại bất động sản. Mỗi mô hình là sự kết hợp (**Blend 50% + 50%**) giữa **CatBoost** và **TabPFN v2**.
- **Đầu vào của CatBoost và TabPFN v2:** Trong V5.5, cả hai thuật toán dùng **cùng một bảng đặc trưng** (`X_transformed`) cho mỗi phân khúc:
  - **Phòng trọ (`catboost_v5_5_room_only.pkl`):** **44 features** (5 phân loại + 39 số).
  - **Căn hộ mini (`catboost_v5_5_g1_room_ccmn.pkl`):** **44 features** (5 phân loại + 39 số).
  - **Căn hộ chung cư (`catboost_v5_5_apt_only.pkl`):** **40 features** (5 phân loại + 35 số).
  - **Nhà nguyên căn (`catboost_v5_5_house_only.pkl`):** **44 features** (5 phân loại + 39 số).
- **Cách xử lý dữ liệu lúc dự đoán (`price_api.py`):** Nếu người dùng nhập thiếu thông tin (ví dụ quên chọn phường, số phòng ngủ, tổng số tầng hoặc tiện ích), V5.5 sẽ **tự điền giá trị mặc định** (ví dụ: thiếu phường → `"Trung tâm <Quận>"`; thiếu số tầng chung cư → `20`) và **dùng từ khóa (Regex) đọc tiêu đề/mô tả** để tự suy luận tiện ích, loại ngõ hoặc hạng dự án.

---

## 2. Tổng quan V6 (Phiên bản Nghiên cứu mới)

- **Trạng thái:** Research-only (`v6_foundation_3` + bản sửa `v6_builder_v3_1`), chưa thay thế V5.5 trên production.
- **Dataset chuẩn (`clean_dataset_v6_trusted.csv`):** Có **3.227 tin đăng sạch** và **71 cột**.
  - *Quan trọng:* **71 cột này KHÔNG phải toàn bộ đều đưa vào mô hình.** Nhiều cột chỉ dùng để lưu dấu vết nguồn gốc dữ liệu (`*_source`, `*_confidence`, `is_*_missing`, `quality_status`) hoặc để chia tập dữ liệu (`listing_id`, `source_url`, `raw_title`).
- **Số lượng feature thực sự đưa vào mô hình V6 (`v6_foundation_3`):**
  - **Phòng trọ (`room`):** **31 features** (5 phân loại + 20 số + 6 biến thống kê giá). Thuật toán đang chọn ở Phase 2.2: **CatBoost + Segment Smearing**.
  - **Căn hộ mini (`mini_apartment_g1`):** **31 features** (5 phân loại + 20 số + 6 biến thống kê giá). Phase 2.2: **Chưa có winner rõ ràng** (Ridge và CatBoost ngang nhau).
  - **Căn hộ chung cư (`apartment`):** **30 features** (4 phân loại + 20 số + 6 biến thống kê giá). Thuật toán đang chọn ở Phase 2.2: **Ridge (`alpha=10`) + Conditional Smearing**.
  - **Nhà nguyên căn (`house`):** **30 features** (4 phân loại + 20 số + 6 biến thống kê giá). Phase 2.2: **CatBoost (Tentative — chưa sẵn sàng tích hợp)**.
- **Triết lý cốt lõi của V6:** Không tự bịa số khi thiếu dữ liệu. Số bị thiếu giữ nguyên `NaN`, chữ bị thiếu giữ `"unknown"`, và **Phường/Xã phải qua bước kiểm duyệt (`ward_verified`)** mới được dùng để tính giá tham khảo.

---

## 3. Các nhóm đặc trưng đầu vào

Cả V5.5 và V6 đều tổ chức thông tin đầu vào thành **5 nhóm chính**:

1. **Thông tin vị trí & loại hình (Categorical):** Loại BĐS, Quận/Huyện, Phường/Xã, mức nội thất, loại ngõ.
2. **Kích thước & kết cấu (Numerical):** Diện tích, số phòng ngủ, số phòng tắm, vị trí tầng, tổng số tầng, và các biến quy đổi như `log_area`, `area_per_bedroom`.
3. **Tiện ích (Amenities):** 12 biến Có/Không (`1` hoặc `0`, V6 cho phép `NaN` nếu không rõ) như điều hòa, nóng lạnh, thang máy, ban công, khóa vân tay... và tổng điểm `amenity_score`.
4. **Thống kê giá theo khu vực (Target-derived / OOF):** Giá thuê trung bình và giá/m² trung bình của các tin đăng khác trong cùng Quận hoặc cùng Phường (tính bằng kỹ thuật Out-Of-Fold để mô hình không "nhìn trộm" đáp án).
5. **Nhóm đặc trưng riêng của V5.5 (đã bỏ ở V6):** Tọa độ địa lý & khoảng cách tới các trường đại học (`WardGeo + UniDist`), các biến tương tác thủ công (`dist_x_furn`, `furn_x_essential`), và các cờ phân loại tự suy đoán từ văn bản (`project_tier`, `is_villa`, `is_cap4`...).

---

## 4. Giải thích từng Feature bằng tiếng Việt dễ hiểu

### A. Nhóm vị trí, loại hình & đặc điểm chung (Biến phân loại)

| Tên kỹ thuật | Tên tiếng Việt | Ý nghĩa | Ví dụ | Vì sao giúp đoán giá? |
|---|---|---|---|---|
| `property_type` | Loại hình BĐS | Phân loại chỗ ở đang cho thuê | `"Phòng trọ"`, `"Căn hộ chung cư"` | Mỗi loại hình có mặt bằng giá hoàn toàn khác nhau. *(V5.5 chỉ dùng ở Phòng trọ & Mini; V6 dùng ở cả 4 phân khúc)* |
| `district` | Quận / Huyện | Tên quận/huyện tại Hà Nội | `"Cầu Giấy"`, `"Đống Đa"` | Quận trung tâm (Hoàn Kiếm, Ba Đình) giá cao hơn vùng ven (Hà Đông, Hoài Đức). |
| `ward` *(V5.5)* | Phường / Xã (thô) | Tên phường chuẩn hóa chuỗi; nếu thiếu gán `"Trung tâm <Quận>"` | `"Dịch Vọng Hậu"` | Cùng một quận nhưng phường trung tâm đắt hơn phường xa. |
| `ward_verified` *(V6)* | Phường / Xã (đã kiểm duyệt) | Chỉ giữ tên phường nếu lấy từ trường có cấu trúc đáng tin cậy; còn lại gán `"unknown"` | `"Trung Hòa"` hoặc `"unknown"` | Tránh việc tên phường suy đoán sai làm nhiễu bảng giá theo phường. |
| `furniture_level` | Mức độ nội thất | Tình trạng trang bị đồ đạc | `"Nội thất đầy đủ"`, `"Nội thất cơ bản"` | Nhà đầy đủ nội thất luôn cho thuê đắt hơn nhà trống từ 500 nghìn – vài triệu/tháng. |
| `alley_type` | Loại ngõ / đường | Độ rộng lối vào nhà (mặt phố, ngõ ô tô, ngõ xe máy...) | `"ngo_o_to"`, `"mat_pho"` | Nhà mặt phố hoặc ngõ ô tô đắt hơn hẳn nhà trong ngõ nhỏ xe máy. |
| `project_tier` *(V5.5)* | Hạng dự án chung cư | Chia 5 hạng (luxury, mid_high, budget, old_collective, standard) bằng từ khóa tên dự án | `"luxury"` (Vinhomes Metropolis) | Chung cư cao cấp giá gấp 2–3 lần chung cư bình dân hoặc tập thể cũ. |
| `dist_x_furn` *(V5.5)* | Cặp Quận × Nội thất | Ghép tên Quận và Nội thất thành 1 nhãn | `"Cầu Giấy\|\|Nội thất đầy đủ"` | Giúp mô hình học nhanh mức giá riêng của combo quận + nội thất. |

### B. Nhóm kích thước, kết cấu & tiện ích (Biến số)

| Tên kỹ thuật | Tên tiếng Việt | Ý nghĩa | Ví dụ | Vì sao giúp đoán giá? |
|---|---|---|---|---|
| `area_m2` | Diện tích (m²) | Diện tích sử dụng của phòng/căn hộ/nhà | `25.0`, `65.0` | Yếu tố quan trọng nhất quyết định giá thuê: diện tích càng lớn giá càng cao. |
| `log_area` | Logarit diện tích | Tính bằng $\ln(1 + \text{area\_m2})$ | `3.26` (với 25 m²) | Làm mượt chênh lệch giữa căn nhỏ (20 m²) và nhà lớn (150 m²), giúp mô hình tuyến tính (như Ridge) dự đoán chuẩn hơn. |
| `bedrooms` | Số phòng ngủ | Số lượng phòng ngủ | `1`, `2`, `3` | Chung cư/nhà càng nhiều phòng ngủ giá càng cao. |
| `bathrooms` | Số phòng tắm / WC | Số lượng phòng vệ sinh | `1`, `2` | Nhà nhiều tầng/nhiều phòng thường cần nhiều WC, phản ánh quy mô nhà. |
| `area_per_bedroom` | Diện tích mỗi phòng ngủ | `area_m2 / bedrooms` | `32.5` m²/phòng | Phân biệt căn hộ rộng rãi (2 ngủ 80 m²) với căn hộ chật (2 ngủ 45 m²). |
| `floor` | Vị trí tầng | Tầng của phòng/căn hộ | `3`, `12` | Chung cư tầng trung/cao có view thoáng thường đắt hơn tầng thấp; trọ tầng cao không thang máy lại rẻ hơn. |
| `total_floors` | Tổng số tầng tòa nhà | Chiều cao của cả tòa nhà | `5`, `25` | Phân biệt nhà thấp tầng với chung cư cao tầng. |
| `has_ac`, `has_water_heater`, `has_parking`, `has_wifi`, `has_elevator`, `has_balcony`, `has_private_bathroom`, `has_fingerprint`, `has_loft`, `free_hours`, `has_washing_machine`, `has_fridge` | 12 tiện ích Có/Không | Điều hòa, nóng lạnh, chỗ để xe, wifi, thang máy, ban công, WC khép kín, khóa vân tay, gác xép, giờ giấc tự do, máy giặt, tủ lạnh | `1` (Có), `0` (Không), `NaN` (Không rõ - V6) | Mỗi tiện ích thiết yếu (điều hòa, thang máy, máy giặt, tủ lạnh...) cộng thêm giá trị trực tiếp vào tiền thuê hàng tháng. |
| `amenity_score` | Tổng điểm tiện ích | Tổng số tiện ích hiện có (từ 0 đến 12) | `7.0` | Tóm tắt nhanh mức độ tiện nghi tổng thể của chỗ ở. |

### C. Nhóm thống kê giá khu vực (Target-derived / OOF)

> **Giải thích đơn giản:** Thay vì chỉ đưa tên chữ `"Cầu Giấy"` vào mô hình, hệ thống tính sẵn **mặt bằng giá tham khảo** của khu vực đó dựa trên dữ liệu quá khứ. Để mô hình không "học vẹt" giá của chính tin đăng đang xét (gây rò rỉ dữ liệu), lúc huấn luyện hệ thống dùng kỹ thuật **OOF (Out-Of-Fold)**: chia dữ liệu làm nhiều phần, lấy giá của các phần khác để tính trung bình cho phần đang xét.

| Tên kỹ thuật | Tên tiếng Việt | Ý nghĩa | Ví dụ | Vì sao giúp đoán giá? |
|---|---|---|---|---|
| `te_type_district` | Giá log trung bình theo Loại × Quận | Giá thuê trung bình (dạng log) của cùng loại BĐS tại quận đó | `15.12` (~3.7 triệu) | Cho mô hình một "mỏ neo" mặt bằng giá của cả quận. |
| `te_type_dist_ward` | Giá log trung bình theo Loại × Quận × Phường | Giá thuê trung bình (dạng log) tại đúng phường đó (có làm mượt về giá quận nếu phường ít tin) | `15.25` (~4.2 triệu) | Chi tiết hơn cấp quận, phản ánh khu vực đắt/rẻ ngay trong cùng 1 quận. |
| `oof_ppm_dist` | Đơn giá/m² (log) theo Quận | Trung bình $\ln(\text{giá} / \text{m}^2)$ của loại BĐS đó tại quận | `11.88` (~144 nghìn/m²) | Đo độ đắt đỏ trên từng mét vuông đất/sàn của quận. |
| `oof_ppm_ward` | Đơn giá/m² (log) theo Phường | Trung bình $\ln(\text{giá} / \text{m}^2)$ tại phường đó | `11.95` (~155 nghìn/m²) | Đo độ đắt đỏ trên từng mét vuông tại đúng phường. |
| `prior_price_dist` | Giá ước lượng sơ bộ theo Quận | Lấy đơn giá/m² của quận nhân với diện tích thực tế (`exp(oof_ppm_dist) * area_m2`) | `3,600,000` VNĐ | Cung cấp một mức giá gợi ý nền tảng tỷ lệ thuận với diện tích. |
| `prior_price_ward` | Giá ước lượng sơ bộ theo Phường | Lấy đơn giá/m² của phường nhân với diện tích thực tế | `3,875,000` VNĐ | Mức giá gợi ý nền tảng chi tiết theo phường và diện tích. |

### D. Nhóm chỉ có ở V5.5 (đã loại bỏ ở V6)

| Tên kỹ thuật | Tên tiếng Việt | Ý nghĩa | Vì sao V6 loại bỏ? |
|---|---|---|---|
| `dist_lat`, `dist_lon` | Vĩ độ, Kinh độ | Tọa độ tâm Phường (hoặc Quận) | Chỉ là tọa độ trung tâm hành chính, không phải tọa độ thật từng nhà; dễ trùng với `district`/`ward`. |
| `km_to_center`, `km_to_caugiay` | Khoảng cách tới trung tâm | Km từ tâm phường đến Hồ Hoàn Kiếm và Cầu Giấy | Độ chính xác cấp phường quá thô, không phản ánh vị trí ngõ/mặt đường. |
| `km_to_nearest_uni`, `km_to_bk_ktqd`, `km_to_dhqg_sp`, `km_to_ptit_hadong` | Khoảng cách tới cụm ĐH | Km tới ĐH gần nhất, cụm Bách-Kinh-Xây, ĐHQG-Sư phạm, PTIT Hà Đông | Không mang lại giá trị rõ rệt cho chung cư cao cấp hay nhà nguyên căn, dễ gây nhiễu theo vùng. |
| `floor_ratio` | Tỷ lệ tầng | `floor / total_floors` | Ở V5.5 khi thiếu `total_floors` phải tự bịa số (5, 20...), làm `floor_ratio` bị sai lệch. |
| `essential_amenities`, `building_amenities`, `furn_num`, `furn_x_essential` | Điểm nhóm tiện ích & tương tác nội thất | Tách riêng tiện ích phòng/tòa nhà và nhân với điểm nội thất | Đã có `amenity_score` và từng tiện ích riêng lẻ; các biến gộp tay làm tăng độ phức tạp không cần thiết. |
| `has_real_floors`, `total_usable_area`, `is_business_front`, `is_cap4`, `is_villa` | Biến nhà đất suy luận (House) | Diện tích sàn tổng (`area * floors`), cờ mặt tiền kinh doanh, nhà cấp 4, biệt thự | Phụ thuộc nặng vào Regex từ tiêu đề và dễ gán sai khi thiếu `total_floors`. |

---

## 5. Feature riêng của từng loại bất động sản

Không phải 4 phân khúc dùng chung một danh sách feature giống hệt nhau:

| Phân khúc | V5.5 Production (CatBoost + TabPFN v2) | V6 Research (`v6_foundation_3`) |
|---|---|---|
| **1. Phòng trọ** | **44 features:** Có `property_type`, `essential_amenities`, `building_amenities`, `furn_num`, `furn_x_essential`, `floor_ratio`, `WardGeo + UniDist`. Không có `alley_type`. | **31 features:** Có cả `furniture_level` và `alley_type`. Bỏ toàn bộ `WardGeo + UniDist` và biến gộp tay. |
| **2. Căn hộ mini** | **44 features:** Dùng chung cấu trúc 44 features như Phòng trọ (model `g1_room_ccmn`). | **31 features:** Cấu trúc giống Phòng trọ (`mini_apartment_g1`), nhưng tách tập dữ liệu và trọng số riêng hoàn toàn. |
| **3. Căn hộ chung cư** | **40 features:** Có **`project_tier`** (hạng dự án) và `floor_ratio`. Không có `property_type`, `alley_type`, `essential_amenities`, `building_amenities`, `furn_num`. | **30 features:** Có `furniture_level`, **bỏ `alley_type`** (chung cư không xét ngõ xe máy/ba gác) và **bỏ `project_tier`** (vì chưa có nguồn xác thực ổn định trong dữ liệu V6). |
| **4. Nhà nguyên căn** | **44 features:** Có **`alley_type`**, **`has_real_floors`**, **`total_usable_area`**, **`is_business_front`**, **`is_cap4`**, **`is_villa`**. Không có `property_type`, `floor_ratio`, `project_tier`. | **30 features:** Có **`alley_type`**, **bỏ `furniture_level`** (chính sách contract V6 chỉ giữ `alley_type` cho nhà nguyên căn), và bỏ toàn bộ cờ suy luận Regex (`is_villa`, `is_cap4`, `total_usable_area`...). |

---

## 6. Bảng so sánh tổng hợp V5.5 và V6

Để tránh nhầm lẫn giữa "cột có trong file CSV" và "feature thực sự đưa vào mô hình", bảng dưới đây phân biệt rõ từng trạng thái:

| Tiêu chí | V5.5 Production | V6 Research (`v6_foundation_3` + `v3.1`) |
|---|---|---|
| **Dữ liệu gốc** | Crawl từ `phongtro123.com` (~1.186 tin ban đầu / bản mở rộng tùy script; chi tiết tập train chính xác của `.pkl` hiện lưu tóm tắt trong metadata) | `clean_dataset_v6_trusted.csv` (**3.227 tin sạch**, **71 cột** gồm cả provenance) |
| **Số cột trong file dữ liệu vs số feature vào model** | Khác nhau (tính thêm geo + OOF lúc train) | **71 cột** trong CSV → chỉ **30–31 features** thực sự vào mô hình |
| **Feature giữ lại (Retained)** | `property_type` (một phần), `district`, `furniture_level`, `area_m2`, `log_area`, `bedrooms`, `bathrooms`, `floor`, `total_floors`, 12 tiện ích, `amenity_score`, `area_per_bedroom`, 6 biến `te_*` / `oof_ppm_*` / `prior_price_*` | Giữ lại toàn bộ các đặc trưng cốt lõi trên; riêng `property_type` được đưa vào đủ cả 4 phân khúc |
| **Feature thêm/nâng cấp (Changed)** | `ward` dùng trực tiếp sau chuẩn hóa chuỗi; thiếu thì điền `"Trung tâm <Quận>"` | Thay bằng **`ward_verified`** (chỉ nhận khi `ward_source == "structured"`, `confidence >= 1.0`, `is_ward_missing == 0`; thiếu giữ `"unknown"`) |
| **Feature bị loại bỏ (Removed)** | Có 8 biến `WardGeo + UniDist`, `dist_x_furn`, `floor_ratio`, `essential_amenities`, `building_amenities`, `furn_num`, `furn_x_essential`, `project_tier`, `has_real_floors`, `total_usable_area`, `is_business_front`, `is_cap4`, `is_villa` | **Loại bỏ toàn bộ** các biến tọa độ tâm phường, biến tương tác thủ công và cờ suy đoán Regex rủi ro cao |
| **Xử lý thiếu dữ liệu (Missing values)** | Tự điền số mặc định lúc inference (`bedrooms=1`, `total_floors=20/5/4`, `has_elevator=0`...) | **Giữ nguyên `NaN`** cho số và `"unknown"` cho chữ (với Ridge dùng `SimpleImputer(median, add_indicator=True)`) |
| **Cách tính biến giá lúc train vs inference** | Train: OOF + full map; Inference: tra cứu từ `te_dist_map`, `te_ward_map`, `ppm_dist_map`, `ppm_ward_map` trong `.pkl` | Train CV: `fit_transform_oof()` (5-fold OOF nội bộ); Inference: `V6FeatureBuilderV31.fit_full()` dùng `ward_verified`, lưu vào `builder_state`, tra cứu qua `transform()` không cần `price_vnd` |
| **Mô hình sử dụng** | 100% CatBoost + TabPFN v2 (Blend 50/50) | Tùy phân khúc: CatBoost (`room`, `house` tentative), Ridge (`apartment`), chưa chốt (`mini_apartment_g1`) |

---

## 7. V6 cải tiến gì so với V5.5?

1. **Chống rò rỉ dữ liệu & chuẩn hóa quy trình đánh giá:** V6 tách rõ `fit_transform_oof()` (cho huấn luyện/CV), `transform()` (cho kiểm thử/dự đoán) và `fit_full()` (đã được vá lỗi đồng bộ `ward_verified` ở `v6_builder_v3_1`). Kết quả kiểm toán Phase 2.1 xác nhận **không có target leakage**.
2. **Không tự bịa dữ liệu khi thiếu:** V5.5 tự điền `bedrooms=1` hay `total_floors=20` khiến mô hình không phân biệt được "thực sự có 1 phòng ngủ" với "người đăng quên nhập". V6 giữ `NaN` và lưu dấu vết nguồn gốc (`provenance`) để mô hình học đúng bản chất.
3. **Kiểm soát chặt chất lượng Phường/Xã (`ward_verified`):** Chỉ dùng tên phường có độ tin cậy cao từ dữ liệu có cấu trúc, tránh suy đoán sai dẫn đến tra cứu sai bảng giá `te_type_dist_ward` và `oof_ppm_ward`.
4. **Đơn giản hóa & giảm nhiễu đặc trưng:** Giảm từ **40–44 features** xuống còn **30–31 features**, bỏ các biến tọa độ tâm phường (`WardGeo + UniDist`) và biến suy luận Regex dễ sai.
5. **Khắc phục sai số hệ thống khi đổi ngược từ `log1p` (Phase 2.2):** Áp dụng **Duan Smearing** ước lượng trên tập huấn luyện giúp giảm mạnh hiện tượng đoán thấp hơn thực tế (ví dụ: Phòng trọ giảm bias `95.7%` xuống còn `-5,960` VNĐ; Chung cư giảm bias tổng thể xuống `-6,944` VNĐ).

---

## 8. Những hạn chế còn tồn tại

1. **V6 chưa được kiểm thử thay thế V5.5 trên Production:** V6 mới dừng ở giai đoạn nghiên cứu (Phase 2.2); **Phòng trọ** và **Căn hộ chung cư** đã sẵn sàng cho bước kiểm tra tích hợp tiếp theo, trong khi **Căn hộ mini** chưa có winner rõ ràng và **Nhà nguyên căn** chưa đạt độ tin cậy để tích hợp.
2. **Thiếu đặc trưng vật lý quan trọng cho Nhà nguyên căn & Chung cư cao cấp (>20 triệu):**
   - Với **Nhà nguyên căn**, dataset thiếu thông tin mặt tiền (mấy mét), độ rộng ngõ chính xác, số tầng thực tế đáng tin cậy, diện tích xây dựng vs diện tích đất và tình trạng nhà mới/cũ → độ giải thích phương sai ($R^2$) của V6 CatBoost mới đạt ~`0.215`.
   - Với **Căn hộ chung cư >20 triệu/tháng**, do bỏ `project_tier` và thiếu thông tin tầng cao/view/nội thất hạng sang cùng số lượng mẫu ít, mô hình vẫn có xu hướng dự đoán thấp hơn thực tế (`93.0%` underprediction ở nhóm `>20M`).
3. **Khác biệt môi trường chạy cho thuật toán phụ trợ:** Trong Phase 2.2, `XGBoost` chưa thể chạy đánh giá lại trên bộ 5 seeds vì môi trường `Python 3.11.9` trước đây không còn trên máy (chỉ có `Python 3.14.10`).
4. **Còn 37 cặp tin đăng khả năng trùng lặp cao trong dataset V6:** Dù đã kiểm tra và tỷ lệ ảnh hưởng sang tập test rất thấp (tối đa `3.68%` ở Nhà nguyên căn), vẫn cần lưu ý khi mở rộng dữ liệu ở các phiên bản sau.

---

## 9. Kết luận

- **V5.5 (Production)** là hệ thống mạnh về kết hợp mô hình (`CatBoost + TabPFN v2`) với bộ **40–44 features** có thêm tọa độ hành chính (`WardGeo + UniDist`) và nhiều quy tắc tự điền/suy luận lúc dự đoán để đảm bảo API luôn chạy ổn định.
- **V6 (Research)** là bước tái cấu trúc theo hướng **minh bạch dữ liệu và chống rò rỉ**: tinh gọn xuống **30–31 features** sạch cho từng phân khúc, giữ nguyên trạng thái thiếu (`NaN`/`unknown`), kiểm duyệt chặt `ward_verified` (đã đồng bộ hoàn toàn ở `v6_builder_v3_1`), và bổ sung hiệu chỉnh `Duan Smearing` giảm sai số lệch dưới.
- Nhờ sự tách bạch này, **V5.5 vẫn tiếp tục phục vụ ổn định trên hệ thống chính**, còn **V6 (Phòng trọ và Chung cư)** đã có nền tảng đặc trưng sạch và rõ ràng để chuẩn bị cho bước kiểm thử tích hợp tiếp theo.
