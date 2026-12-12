# BENCHMARK GAP ANALYSIS — Đánh Giá Khoa Học & Phân Tích Khoảng Trống

## 1. Kiểm tra tính khoa học (Scientific Audit)

### 1.1 Trùng lặp tin đăng giữa Train và Test
- **Tập `clean_dataset_v6_trusted.csv` (3,227 dòng)**: Đã xác minh qua `v6_candidate_report.json` (`group_info: {"groups": 3227, "duplicate_groups": 0}`). Không có tin đăng trùng lặp; các script V6 (`benchmark_v6_five_models.py`, `evaluate_v6_stability.py`, `compare_catboost_specialists.py`, `train_v6_candidate.py`) đều dùng `GroupShuffleSplit` theo `(listing_id, source_url, raw_title|area_m2)`.
- **Tập `clean_dataset_v5_3.csv` (3,678 dòng)**: Có 3,678 `source_url` duy nhất nhưng tồn tại **77 cặp trùng `(raw_title, area_m2, district)`** (~2.1%). Vì `train_v5_3_all.py`, `train_v5_4_geo.py` và `train_v5_5_ward_geo_blend.py` dùng `train_test_split` ngẫu nhiên thay vì `GroupShuffleSplit`, một tỷ lệ nhỏ tin đăng giống nhau có thể nằm ở cả train và test ở các bản V5.x.

### 1.2 OOF Target Encoding, PPM & Prior Price (Kiểm tra Leakage)
- Đã kiểm tra trực tiếp `compute_oof_stat()` trong [train_v5_3_all.py](file:///D:/DA/ProTech_ProjectPTIT-hieu/ai_service/ml/train_v5_3_all.py#L47-L66) (được kế thừa bởi V5.4, V5.5 và `train_v5_on_v6.py`):
  - **Không rò rỉ từ tập Test**: `smooth_all` và `global_mean` chỉ fit trên `X_tr`, sau đó map sang `X_te`.
  - **Tính OOF bên trong từng fold**: `oof` trên `X_tr` được tạo bằng `KFold(n_splits=5, shuffle=True, random_state=42)`. Khi chọn `early_stopping` `best_iters`, vòng lặp CV bên trong dùng đúng `KFold(5, shuffle=True, random_state=42)` nên `val_i` chỉ nhận `oof[val_i]` tính từ 4 fold còn lại.
  - **Không rò rỉ PPM/Prior**: `oof_ppm_dist`, `oof_ppm_ward`, `prior_price_dist`, `prior_price_ward` đều tính từ `oof` của tập train.
- Trong [evaluate_v6_stability.py](file:///D:/DA/ProTech_ProjectPTIT-hieu/ai_service/ml/evaluate_v6_stability.py#L83-L94), `add_target_encoding` fit chỉ trên từng training partition của mỗi seed.

### 1.3 Độ đồng nhất Feature Engineering giữa Training & Inference
- Kiểm tra [price_api.py](file:///D:/DA/ProTech_ProjectPTIT-hieu/ai_service/price_api.py#L548-L680):
  - **V5.5 / V5.4**: Khớp công thức với lúc train (`ml/geo_constants.py`, `te_dist_map`, `te_ward_map`, `ppm_dist_map`, `ppm_ward_map`, `project_tier`, `alley_type`, `total_usable_area`).
  - **Cảnh báo nếu chuyển sang V6**: `price_api.py` hiện vẫn biến phường thiếu thành `"Trung tâm {district}"` và tự điền heuristic cho `bedrooms`/`bathrooms`/`total_floors` (phù hợp V5.x, **không khớp V6** vốn giữ `NaN` và `"unknown"`). Cần nhánh tiền xử lý V6 riêng nếu sau này promote model V6.

### 1.4 Temporal Validation & Phân phối giá
- **Temporal Validation**: Đã xác minh trong `ml_v6_stability_ablation_report.json` (`"unique_dates": 1, "dates": ["2026-11-25"]`). Không đủ mốc thời gian đa ngày để đánh giá temporal; tuân thủ nguyên tắc không tự bịa timestamp.
- **Khác biệt phân phối giá (đặc biệt Nhà nguyên căn)**: `v5_2` (V5.4/V5.5) cắt trần `<= 45M` và dùng `has_real_floors` nội suy, nên WAPE = 31.4%–32.8%. `clean_dataset_v6_trusted.csv` giữ nguyên nhà giá cao (tới 80M/tháng) và giữ `NaN` thật ở số tầng/phòng ngủ, khiến WAPE tăng lên 40.6%–45.0% trên mọi thuật toán.

---

## 2. Trạng thái Benchmark theo Thuật toán & Phân khúc

| Thuật toán | Phòng trọ | Căn hộ mini | Nhà nguyên căn | Căn hộ chung cư | Ghi chú |
|---|---|---|---|---|---|
| **CatBoost** | Đầy đủ (V3–V6, 5-seed) | Đầy đủ (V3–V6, 5-seed) | Đầy đủ (V3–V6 + 5-seed bổ sung) | Đầy đủ (V3–V6 + 5-seed bổ sung) | Đã đo cả Shared & Specialist, có/không OOF+Geo |
| **Random Forest** | Đầy đủ (V3–V6) | Đầy đủ (V3–V6) | Đầy đủ (V3–V6 + 5-seed bổ sung) | Đầy đủ (V3–V6 + 5-seed bổ sung) | Ổn định nhưng infer chậm hơn GBDT (~0.2–0.4 ms/row) |
| **Ridge Regression** | Đầy đủ (V3, V5, V6) | Đầy đủ (V3, V5, V6) | Đầy đủ (V3, V5, V6 + 5-seed) | Đầy đủ (V3, V5, V6 + 5-seed) | Rất mạnh ở Chung cư trên 22 feature sạch (WAPE 22.68%) |
| **XGBoost** | Đầy đủ trên V6 (1-split `20261126`) | Đầy đủ trên V6 (1-split `20261126`) | Đầy đủ trên V6 (1-split `20261126`) | Đầy đủ trên V6 (1-split `20261126`) | Thiếu 5-seed stability (package `xgboost` không cài trong Python 3.14 hiện tại) |
| **LightGBM** | Đầy đủ trên V6 (1-split `20261126`) | Đầy đủ trên V6 (1-split `20261126`) | Đầy đủ trên V6 + 5-seed bổ sung | Đầy đủ trên V6 + 5-seed bổ sung | Đã đo 5-seed ở Chung cư & Nhà; thiếu 5-seed ở Phòng trọ/CCMN |
| **TabPFN v2 & Blend** | Đầy đủ (V3, V5, V5.5, V5-on-V6) | Đầy đủ (V3, V5, V5.5, V5-on-V6) | Đầy đủ (V3, V5, V5.5, V5-on-V6) | Đầy đủ (V3, V5, V5.5, V5-on-V6) | Đã đo cả `CB-only` vs `Blend 50/50` trên cùng tập test V6 |

---

## 3. Khoảng trống đã phát hiện & Thí nghiệm bổ sung đã chạy

1. **Khoảng trống đã lấp bằng thí nghiệm bổ sung (`scratch/eval_v6_house_apt_stability.py`)**:
   - `evaluate_v6_stability.py` trước đây chỉ chạy 5-seed stability cho `Phòng trọ + Căn hộ mini`. Tôi đã chạy bổ sung 5-seed `GroupShuffleSplit` trên `clean_dataset_v6_trusted.csv` cho `Căn hộ chung cư` (N=619) và `Nhà nguyên căn` (N=814) với `CatBoost`, `RandomForest`, `Ridge`, `LightGBM` (đo đủ 9 chỉ số, gồm cả `±15%`).
2. **Khoảng trống môi trường / còn lại (ghi nhận trung thực, không tự cài thêm hay giả lập)**:
   - `xgboost` chưa cài trong runtime Python 3.14 (`available_optional.xgboost = false`), nên không chạy lại 5-seed stability cho XGBoost (đã có kết quả fair 1-split trong `ml_v6_five_model_benchmark.json`).
   - `±15%` chưa có trong `ml_v6_five_model_benchmark.json` và `model_comparison_tabpfn.json` (đã ghi `Not verified`).
   - Chưa có benchmark **XGBoost/LightGBM kết hợp bộ 40–44 feature OOF+Geo của V5.5** trên `v6_trusted` (hiện `benchmark_v6_five_models.py` chỉ dùng 22 feature cơ bản). Tuy nhiên, dữ liệu 22-feature và 44-feature đã đủ rõ xu hướng để ra quyết định lựa chọn mô hình cuối cùng.
