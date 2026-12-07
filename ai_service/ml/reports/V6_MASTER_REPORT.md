# Smart PropTech V6 — Master Technical Report

**Ngày tổng hợp:** 2026-12-02  
**Phạm vi:** Toàn bộ vòng đời dữ liệu, mô hình và triển khai hệ thống định giá thuê bất động sản V6 (`ai_service/`, `server/`, `client/`)  
**Trạng thái phê duyệt hiện tại:** `VERIFIED_PARTIAL_V6_RUNTIME_NOT_FULL_FOUR_SEGMENT_PRODUCTION` (`V6_PROMOTION_RECORD.json`)  
**Nguồn xác thực chính:** `models/v6_production/V6_PROMOTION_RECORD.json`, `models/v6_production/v6_manifest.json`, `ml/reports/PHASE1_DATASET_QUALITY_REPORT.md`, `ml/research/phase2/PHASE2_FEATURE_ENGINEERING_REPORT.md`, `ml/research/phase3/PHASE3_CATBOOST_OPTIMIZATION_REPORT.md`, `ml/reports/V6_FINALIZATION_REPORT.md`, `ml/reports/V6_TABPFN_V6_EXPERIMENT.json`.

---

## 1. Trạng thái Production hiện tại theo 4 phân khúc

Hệ thống V6 hiện vận hành ở chế độ **partial production** qua `ai_service/api/price_api.py` và `ai_service/ml/inference/v6_runtime.py`: chỉ mở dự đoán cho **2 phân khúc đạt chuẩn**, chặn có kiểm soát `503 SEGMENT_NOT_READY` cho **2 phân khúc chưa đạt chuẩn** (không chế tạo giá giả, không tự ý dùng model phân khúc khác). Bộ **V5.5 production** (`models/production/`) và **V5.4 fallback** (`models/fallback/`) được giữ nguyên vẹn để rollback tức thì qua biến môi trường.

| Phân khúc | Profile ID | Trạng thái | Thuật toán & Config | Artifact đang active | CV MAE (VNĐ) | WAPE (%) | $R^2$ | Ghi chú / Điều kiện |
|---|---|---|---|---|---:|---:|---:|---|
| **Phòng trọ** | `room` | ✅ `READY` | CatBoost (`cb_d5_lr05_i300_l2_12`) + `segment_smearing` (`×1.037609`) | `models/v6_production/room_v6.pkl` | 703,917 | 20.75% | 0.4622 | Hỗ trợ giải thích SHAP; Bias `-5,960` VNĐ |
| **Căn hộ chung cư** | `apartment` | ⚠️ `READY_WITH_TAIL_LIMITATION` | Ridge (`alpha=10.0`) + `conditional_smearing` | `models/v6_production/apartment_v6_v6_final.pkl` *(rebuild sklearn 1.6.1)* | 2,114,722 | 23.88% | 0.5601 | Phải hiện cảnh báo khi giá dự đoán $\ge 20$ triệu/tháng (tail $>20$M underpred 93.05%) |
| **Căn hộ mini** | `mini_apartment_g1` | ⛔ `NOT_READY` | — | `null` (`NOT_PROMOTED`) | — | — | — | `NO_CLEAR_WINNER` (Ridge 903k vs CatBoost 910k, chênh 0.74%) |
| **Nhà nguyên căn** | `house` | ⛔ `NOT_READY` | — | `null` (`NOT_PROMOTED`) | — | — | — | `TENTATIVE_NOT_READY_FOR_INTEGRATION` (`R²=0.215`, WAPE `42.11%`) |

**Môi trường phục vụ đã khóa:** `.venv-v6-final` (`Python 3.11.9`, `scikit-learn 1.6.1`, `catboost 1.2.10`, `fastapi 0.162.4`, `uvicorn 0.54.0`, lock tại `requirements-v6-final.lock.txt`).

---

## 2. Dataset và Feature Foundation

### 2.1. Trusted Dataset (`clean_dataset_v6_trusted.csv`)
- **SHA256:** `DAB50488D8ECEE71278C2BC045B833A7B07E06F8DBB7463BF0DC54B1A9146903`
- **Quy mô:** **3,227 bản ghi**, **71 cột nguồn** (lưu dữ liệu cách ly tại `data/quarantine/clean_dataset_v6_quarantine.csv`).
- **Phân bổ:** Phòng trọ **1,262** (39.1%) · Nhà nguyên căn **814** (25.2%) · Căn hộ chung cư **619** (19.2%) · Căn hộ mini **532** (16.5%).
- **Đặc điểm chất lượng:**
  - `0` bản ghi trùng lặp toàn dòng, `0` trùng `listing_id`, `0` trùng `source_url`.
  - Target `price_vnd`: `0` missing/âm/zero; min `600,000`, median `4,600,000`, mean `~6,536,972`, P95 `15,000,000`, P99 `35,000,000`, max `80,000,000` VNĐ/tháng.
  - Không cắt bỏ outlier tự động; giữ nguyên `NaN` thật cho các thuộc tính tùy chọn bị thiếu khi crawl.

### 2.2. Feature Contract & Builder Lifecycle
- **Contract:** `v6_foundation_3` (`ml/features/v6_contract.py`) — **31 features** cho `room` và `mini_apartment_g1`; **30 features** cho `apartment` và `house`.
- **Builder:** `v6_builder_v3_1` (`ml/features/v6_builder_v3_1.py`) + `ml/features/v6_group_oof.py` — khắc phục sai lệch `fit_full()` dùng `ward_verified` đồng nhất với `fit_transform_oof()` và `transform()`.
- **Nguyên tắc chống leakage:** Toàn bộ biến suy diễn từ target (`te_type_district`, `te_type_dist_ward`, `oof_ppm_dist`, `oof_ppm_ward`, `prior_price_dist`, `prior_price_ward`) được tính qua `GroupKFold` nội bộ trên tập phát triển, chỉ ánh xạ bảng thống kê fit từ train sang valid/test/inference.

---

## 3. Tổng hợp kết quả qua các Phase nghiên cứu

### 3.1. Phase 0.4 & Phase 1 — Kiểm định dữ liệu & Đóng gói sạch
- **Phase 0.4:** Archive thành công 4 file từ 2 run aborted (`run_20261127_01`, `run_20261127_02`) vào `models/archive/v6_phase2_aborted/` (4/4 khớp SHA256).
- **Phase 1 (`PASS_WITH_LIMITATIONS`):** Xác nhận tính toàn vẹn 3,227 dòng dữ liệu trusted; phát hiện 37 cặp nghi ngờ trùng lặp tiềm năng (contamination tối đa `3.68%` ở `house`, dưới ngưỡng 5%) và thiếu đặc trưng vật lý nhà nguyên căn.

### 3.2. Phase 2, 2.1 & 2.2 — Benchmark, Kiểm định độ tin cậy & Tối ưu Smearing
- **Phase 2 (`run_20261127_03`) & Phase 2.1 (`run_20261127_04`):** Xác nhận không có target leakage; phát hiện Ridge bất ổn nghiêm trọng ở `house` (CV `172.9%`) và underprediction ở đuôi giá cao của `apartment`.
- **Phase 2.2 (`run_20261127_05`, 5 seeds × 3 folds = 15 evaluations):**
  - **Phòng trọ (`CatBoost`):** Tuning `cb_d5_lr05_i300_l2_12` + `segment_smearing` đạt MAE **703,917 VNĐ** (CV `3.45%`), RMSE **915,674**, $R^2$ **0.4622**, cắt giảm **95.7% bias** (`-139.6k -> -6.0k VNĐ`).
  - **Căn hộ chung cư (`Ridge alpha=10`):** Áp dụng `conditional_smearing` giảm bias tổng thể xuống **-6,944 VNĐ**, nhóm `12–20M` MAE giảm `3.64M -> 3.42M`, nhóm `>=15M` MAE giảm `6.41M -> 5.82M`, nhưng nhóm `>20M` vẫn underpred **93.05%**.
- **Phase 2 — Nghiên cứu Feature Engineering (`ml/research/phase2/`):**
  - Trạng thái: **`PASS_WITH_LIMITATIONS — RETAIN BASELINE FEATURE CONTRACT`**.
  - Phát hiện `oof_ppm_*` và `prior_price_*` đang trùng lặp ngữ nghĩa stat-map trong code Foundation hiện tại (đề xuất xem xét gỡ `prior_price_*` ở contract tương lai, chưa sửa contract hiện tại).
  - Nhóm tương tác thử nghiệm (`area_x_bedrooms`, `area_x_bathrooms`, `floor_ratio`, `district_x_property_type`, `furniture_x_property_type`) làm xấu MAE ở Room và Apartment → **không thêm vào production contract**.

### 3.3. Phase 3 — Tối ưu Hyperparameter CatBoost (`ml/research/phase3/`)
- Trạng thái: **`PASS_WITH_LIMITATIONS — RESEARCH ONLY, NO PROMOTION`**.
- **Vai trò các thuật toán:**
  - **CatBoost** là model nghiên cứu và tối ưu chính trên các phân khúc V6.
  - **XGBoost & LightGBM** chỉ đóng vai trò model tham chiếu khi cần trong benchmark (đã có trong `.venv-v6-final`, không phải hướng tối ưu chính).
  - **TabPFN (`tabpfn==2.2.1`)** chỉ giữ vai trò thử nghiệm đối chiếu (`V6_TABPFN_V6_EXPERIMENT.json`), **không promote và không tự ý chạy lại**. Trên 3 grouped dev folds:
    - *Room:* TabPFN MAE `712,512` (WAPE `21.07%`, độ trễ `80.5 ms/row`) kém hơn CatBoost MAE `692,810` (WAPE `20.49%`).
    - *Apartment:* TabPFN MAE `2,187,356` (WAPE `24.62%`, độ trễ `54.1 ms/row`) kém hơn Ridge MAE `2,129,325` (WAPE `23.96%`).
- **Kết quả tìm kiếm thô CatBoost (trên 3 dev folds cố định, không đụng final holdout):**
  - **Room:** Cấu hình `d4_i500_l10` đạt MAE **686,832 VNĐ** (WAPE `20.32%`, std `17,711`) so với baseline `692,810` (WAPE `20.49%`, std `21,684`) → ghi nhận **`IMPROVED_RESEARCH_ONLY`**, giữ nguyên production hiện tại cho tới khi kiểm định đầy đủ hơn.
  - **Mini Apartment/G1, Apartment, House:** `NO_SIGNIFICANT_IMPROVEMENT`.

---

## 4. Các giới hạn hiện tại & Công việc thực sự còn cần làm

### 4.1. Giới hạn kỹ thuật & dữ liệu
1. **Phân khúc Nhà nguyên căn (`house`) và Căn hộ mini (`mini_apartment_g1`) chưa thể mở production:** Nhà nguyên căn thiếu dữ liệu vật lý cốt lõi (mặt tiền, độ rộng ngõ, số tầng thực, hiện trạng nhà); Căn hộ mini cỡ mẫu mỏng (532 mẫu) khi tách riêng khỏi Phòng trọ.
2. **Đuôi giá cao Căn hộ chung cư (`> 20 triệu/tháng`):** Vẫn underpredict mạnh (`93.05%`) do thiếu mẫu cao cấp và thiếu biến phân hạng dự án (`project_tier`) trong `v6_foundation_3`.
3. **Thiếu Temporal Validation:** Dữ liệu trusted hiện tại chủ yếu có 1 mốc crawl (`2026-11-25`), chưa đo được độ trôi theo thời gian.
4. **Hiệu chỉnh khoảng giá & ngữ nghĩa API ward:** `price_range` ±10% là heuristic quy ước (chưa phải Conformal calibrated interval); `ward` người dùng nhập ở API hiện được gắn nhãn như structured evidence.
5. **Khoảng cách hiệu năng với V5.5 trên cùng dữ liệu (`V5-on-V6`):** Phòng trọ V6 (`704k` MAE) vẫn còn dư địa cải thiện so với `V5-on-V6` (`623k` MAE) nếu bổ sung có kiểm soát tương tác nội thất và `project_tier` vào contract tương lai (`v6_foundation_4`).

### 4.2. Công việc còn cần làm (theo thứ tự ưu tiên)
1. **Thực thi cleanup kho lưu trữ** theo `V6_CLEANUP_PLAN.md` (xóa cache/staging/log tạm, archive báo cáo lịch sử, giữ nguyên tuyệt đối production/foundation/evidence).
2. **Kiểm thử E2E xác thực đầy đủ** giữa Node.js (`3000`) ↔ FastAPI (`8001`) ↔ React (`5173`) với tài khoản đăng nhập thật khi MySQL chạy ổn định (và cài `httpx2` nếu muốn bật lại `TestClient`).
3. **Nâng cấp dữ liệu & Contract (`v6_foundation_4` trong giai đoạn sau):** Thu thập thêm dữ liệu đa thời điểm, bổ sung trường vật lý nhà nguyên căn, thử nghiệm chiến lược G1 cho Căn hộ mini và `project_tier` cho Chung cư.
