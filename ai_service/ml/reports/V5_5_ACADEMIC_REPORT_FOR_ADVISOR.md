# Báo Cáo Kỹ Thuật Mô Hình Dự Đoán Giá Thuê Bất Động Sản — Phiên Bản V5.5

**Dự án:** Smart PropTech — AI Rental Price Prediction (Khu vực Hà Nội)  
**Phạm vi:** Tài liệu tổng hợp kiến trúc, đặc trưng, phương pháp huấn luyện và kết quả thực nghiệm của hệ thống **V5.5 Production**  
**Ngày tổng hợp:** 2026-11-27

---

## 1. Giới thiệu bài toán & Mục tiêu

Bài toán đặt ra là xây dựng mô hình Học máy dự đoán **giá thuê bất động sản theo tháng (VNĐ/tháng)** tại thị trường Hà Nội dựa trên thông tin tin đăng (diện tích, quận/phường, loại hình bất động sản, số phòng, tầng, mức độ nội thất và danh sách tiện ích đi kèm).

Đặc thù thị trường cho thuê Hà Nội có sự phân hóa rất mạnh theo **loại hình bất động sản** (ví dụ: phòng trọ sinh viên dao động 2–5 triệu/tháng, trong khi nhà nguyên căn hoặc chung cư cao cấp có thể lên tới 15–45 triệu/tháng, chịu tác động bởi các yếu tố hoàn toàn khác nhau). Do đó, thay vì dùng 1 mô hình chung duy nhất, hệ thống **V5.5** áp dụng kiến trúc **4 mô hình chuyên biệt theo phân khúc (Segment-Specific Models)**:

1. **Phòng trọ (`room_only`)**
2. **Căn hộ mini (`g1_room_ccmn`)** — Huấn luyện gộp dữ liệu Phòng trọ + Căn hộ mini (G1) để khắc phục cỡ mẫu nhỏ của Căn hộ mini.
3. **Căn hộ chung cư (`apt_only`)**
4. **Nhà nguyên căn (`house_only`)**

---

## 2. Dữ liệu & Quy trình chia tập huấn luyện

Nguồn dữ liệu được thu thập và làm sạch qua pipeline của dự án (`clean_dataset_v5_3.csv` và `clean_dataset_v5_2.csv`):

| Phân khúc | File dữ liệu | Tổng số mẫu | Tập Train (80%) | Tập Test Holdout (20%) | Ghi chú xử lý |
|---|---|---:|---:|---:|---|
| **Phòng trọ** | `clean_dataset_v5_3.csv` | 1,385 | 1,108 | 277 | Lọc trần 10 triệu/tháng |
| **G1 (Phòng trọ + Căn hộ mini)** | `clean_dataset_v5_3.csv` | 2,082 | 1,665 | 277 (Phòng trọ) + 140 (CCMN) | Stratified split theo `property_type`, lọc trần 12 triệu/tháng |
| **Căn hộ chung cư** | `clean_dataset_v5_3.csv` | 693 | 554 | 139 | Lọc trần 45 triệu/tháng |
| **Nhà nguyên căn** | `clean_dataset_v5_2.csv` | 1,027 | 821 | 206 | Lọc trần 45 triệu/tháng, có xử lý `has_real_floors` |

* **Biến mục tiêu (Target Transformation):** Áp dụng biến đổi logarit $y_{\text{target}} = \log(1 + \text{price\_vnd})$ nhằm ổn định phương sai của phân phối giá lệch phải.
* **Kiểm soát tìm siêu tham số:** Sử dụng **5-Fold Cross-Validation** (`KFold(n_splits=5, shuffle=True, random_state=42)`) bên trong tập Train (80%) để xác định số vòng lặp tối ưu (`best_iters` qua `early_stopping`) trước khi huấn luyện mô hình cuối.

---

## 3. Kỹ thuật Trích xuất Đặc trưng (Feature Engineering)

Hệ thống V5.5 sử dụng **44 đặc trưng** cho Phòng trọ, G1, Nhà nguyên căn và **40 đặc trưng** cho Căn hộ chung cư (gồm 5 biến phân loại và 35–39 biến số). Các nhóm đặc trưng chính gồm:

### 3.1. Nhóm Thống kê Mục tiêu Out-of-Fold (OOF Target Encoding & PPM)
Để đưa mặt bằng giá khu vực vào mô hình mà **không gây rò rỉ dữ liệu (data leakage)**, toàn bộ các đặc trưng thống kê giá được tính bằng **5-fold OOF nội bộ trên tập Train**, và chỉ lấy bảng tra cứu (lookup map) từ tập Train để ánh xạ sang tập Test/Inference, kết hợp **Bayesian Smoothing** ($m = 8.0$ cho cấp Quận, $m = 6.0$ cho cấp Quận + Phường):
* `te_type_district`, `te_type_dist_ward`: Trung bình $\log(1+\text{giá})$ theo `(loại hình, quận)` và `(loại hình, quận, phường)`.
* `oof_ppm_dist`, `oof_ppm_ward`: Trung bình log đơn giá/m² $\log(\text{giá} / \text{diện tích})$ theo quận và phường.
* `prior_price_dist`, `prior_price_ward`: Giá tham chiếu tiên nghiệm tính từ $\exp(\text{oof\_ppm}) \times \text{area\_m2}$.

### 3.2. Nhóm Địa lý Chi tiết Cấp Phường & Khoảng cách Đại học (`WardGeo + UniDist` — 8 đặc trưng)
Khắc phục hạn chế chỉ dùng tâm Quận của các phiên bản trước, V5.5 bổ sung từ điển tọa độ chi tiết tới cấp **Phường/Xã** tại Hà Nội (`WARD_COORDS`, tự động fallback về `DISTRICT_COORDS` nếu phường chưa có trong từ điển):
* `dist_lat`, `dist_lon`: Vĩ độ và kinh độ của phường/quận.
* `km_to_center`: Khoảng cách (km) tới trung tâm Hà Nội (Hồ Gươm: `21.0285, 105.8542`).
* `km_to_caugiay`: Khoảng cách (km) tới trung tâm khu vực Cầu Giấy (`21.0362, 105.7906`).
* `km_to_nearest_uni`: Khoảng cách tới cụm trường đại học gần nhất trong 7 cụm ĐH lớn tại Hà Nội (Bách-Kinh-Xây, ĐHQG-Sư Phạm, Thủy Lợi-KHTN, Ngoại Thương-GTVT, PTIT Hà Đông, Thương Mại-Công Nghiệp, Học viện Nông nghiệp).
* `km_to_bk_ktqd`, `km_to_dhqg_sp`, `km_to_ptit_hadong`: Khoảng cách trực tiếp tới 3 cụm ĐH trọng điểm có mật độ sinh viên thuê trọ cao nhất.

### 3.3. Nhóm Đặc trưng Vật lý, Tiện ích & Tương tác
* **Đặc trưng chung & Tiện ích:** `area_m2`, `log_area`, `floor`, `total_floors`, `floor_ratio`, `bedrooms`, `bathrooms`, `area_per_bedroom`, cùng 12 biến nhị phân tiện ích (`has_ac`, `has_water_heater`, `has_parking`, `has_wifi`, `has_elevator`, `has_balcony`, `has_private_bathroom`, `has_fingerprint`, `has_loft`, `free_hours`, `has_washing_machine`, `has_fridge`) và `amenity_score`.
* **Đặc trưng tương tác (Phòng trọ & G1):** `furniture_level`, `furn_num`, `dist_x_furn` (Quận × Nội thất), `essential_amenities`, `building_amenities`, `furn_x_essential`.
* **Đặc trưng riêng Căn hộ chung cư:** `project_tier` — trích xuất từ tiêu đề tin đăng bằng biểu thức chính quy để phân 5 phân khúc dự án (`luxury`, `mid_high`, `budget`, `old_collective`, `standard`).
* **Đặc trưng riêng Nhà nguyên căn:** `alley_type` (loại ngõ/mặt phố), `total_usable_area` (tổng diện tích sử dụng), `has_real_floors`, `is_business_front`, `is_cap4`, `is_villa`.

---

## 4. Kiến trúc Mô hình Lai (Hybrid Ensemble: CatBoost + TabPFN v2)

V5.5 kết hợp hai dòng mô hình bổ trợ nhau với tỷ trọng **50% CatBoost + 50% TabPFN v2** trên không gian $\log(1+\text{price})$:

1. **CatBoost Regressor (`catboost 1.2.10`):**
   - Thuật toán Gradient Boosted Decision Trees mạnh trong xử lý trực tiếp các biến phân loại tiếng Việt (`district`, `ward`, `furniture_level`, `dist_x_furn`, `project_tier`, `alley_type`) thông qua Ordered Target Statistics.
   - Cấu hình: `learning_rate=0.04`, `depth=4..5`, `l2_leaf_reg=4..5`, hàm mất mát `RMSE` (riêng Chung cư dùng `MAE` để giảm ảnh hưởng ngoại lai). Số cây hội tụ từ `482` (Chung cư) đến `1,007` (Phòng trọ).
2. **TabPFN v2 (`tabpfn 10.2.0`):**
   - Mô hình Transformer tiền huấn luyện cho dữ liệu bảng (Tabular Foundation Model), có khả năng suy luận theo ngữ cảnh (in-context learning) đặc biệt hiệu quả trên các tập dữ liệu bảng kích thước vừa và nhỏ (~500–2,000 mẫu).
3. **Cơ chế dự phòng (Fallback V5.4):**
   - Toàn bộ 4 model V5.5 kèm sẵn cặp **Fallback V5.4** (thuần CatBoost, kích thước nhỏ gọn `0.33–0.60 MB/file`) trong `models/fallback/`. Nếu môi trường suy luận gặp lỗi GPU/TabPFN, API tự động chuyển về V5.4 để đảm bảo dịch vụ không gián đoạn.

---

## 5. Kết quả Thực nghiệm & Đánh giá

### 5.1. Kết quả trên tập Test Holdout (20%) của từng phân khúc V5.5

| Phân khúc | N (Test) | MAE (VNĐ) | MedAE (VNĐ) | RMSE (VNĐ) | $R^2$ | WAPE (%) | MAPE (%) | Trong ±10% | Trong ±15% | Trong ±20% |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Phòng trọ** (`room_only`) | 277 | **648,481** | 510,574 | 832,555 | **0.5026** | 19.07% | 20.88% | 30.0% | 45.8% | **60.3%** |
| **Căn hộ mini** (`g1_room_ccmn`) | 140 | **830,833** | 541,949 | 1,148,053 | **0.5520** | **16.45%** | 16.82% | 38.6% | 59.3% | **70.7%** |
| **Căn hộ chung cư** (`apt_only`) | 139 | **1,979,450** | 1,067,935 | 3,266,482 | **0.5258** | 22.02% | 20.41% | 36.0% | 48.9% | **57.6%** |
| **Nhà nguyên căn** (`house_only`) | 206 | **2,737,902** | 1,875,270 | 4,130,885 | **0.3899** | 31.41% | 38.23% | 23.3% | 36.4% | **42.2%** |

*(Ghi chú: Trên mô hình G1, tập test Phòng trọ riêng đạt MAE 672,751 VNĐ, $R^2$ 0.371; do đó Phòng trọ sử dụng mô hình chuyên biệt `room_only` cho hiệu quả cao hơn).*

### 5.2. Kiểm chứng tính tổng quát trên dữ liệu sạch V6 (`V5-on-V6`)
Khi đưa nguyên kiến trúc 40–44 đặc trưng của V5.5 chạy trên tập dữ liệu sạch hoàn toàn V6 (`clean_dataset_v6_trusted.csv`, 3,227 mẫu, giữ nguyên `NaN` thật không điền giả):
* **Phòng trọ:** Đạt MAE **622,550 VNĐ** ($R^2 = 0.5387$, ±20% đạt **64.4%**).
* **Căn hộ mini (G1):** Đạt MAE **897,324 VNĐ** (WAPE **17.41%**, ±20% đạt **71.7%**).
* **Căn hộ chung cư:** Đạt MAE **1,997,415 VNĐ** ($R^2$ tăng mạnh lên **0.6513**, ±20% đạt **61.3%**).
* **Nhà nguyên căn:** Khi bỏ ngưỡng lọc `<= 45 triệu/tháng`, MAE tăng lên **5.76M VNĐ** ($R^2 = 0.2907$), cho thấy hạn chế cố hữu do thiếu dữ liệu mặt tiền/số tầng thực tế.

---

## 6. Kết luận: Ưu điểm & Hạn chế của V5.5

### Ưu điểm nổi bật
1. **Độ chính xác thực tế tốt trên các phân khúc phổ biến:** Phòng trọ (~648k MAE), Căn hộ mini (~831k MAE, hơn 70% dự đoán nằm trong ngưỡng ±20%), Chung cư ($R^2$ đạt 0.53–0.65).
2. **Hệ thống đặc trưng phong phú và sát thực tế thị trường Hà Nội:** Kết hợp tốt giữa định vị cấp Phường (`WardGeo`), khoảng cách cụm trường ĐH (`UniDist`), thống kê khu vực chống leakage (`OOF TE/PPM`) và phân hạng chung cư (`project_tier`).
3. **Có cơ chế Fallback V5.4** đảm bảo tính sẵn sàng khi triển khai.

### Hạn chế còn tồn tại (tiền đề cho nghiên cứu V6)
1. **Chi phí triển khai TabPFN v2 lớn:** Tổng 4 file `.pkl` nặng **239 MB**, độ trễ mỗi request khoảng **2–9 giây** (cần GPU CUDA để đạt tốc độ tốt), trong khi mức đóng góp biên của TabPFN so với thuần CatBoost chỉ khoảng **0.02%–0.32% WAPE**.
2. **Không hỗ trợ giải thích SHAP trực tiếp** cho phần dự đoán của TabPFN v2.
3. **Quy trình chia tập dữ liệu của V5.x:** Dùng `train_test_split` ngẫu nhiên trên `clean_dataset_v5_3.csv` (còn ~2.1% cặp tin đăng có tiêu đề & diện tích giống nhau) và có áp dụng heuristic điền khuyết ở tầng API. Đây là các điểm được đặt làm mục tiêu chuẩn hóa lại trong thế hệ mô hình V6 tiếp theo.
