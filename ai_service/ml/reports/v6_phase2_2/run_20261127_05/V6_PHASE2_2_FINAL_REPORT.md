# V6 Phase 2.2 — Final Optimization & Selection Report

**Dự án:** Smart PropTech — AI Rental Price Prediction (Hà Nội)  
**Run ID:** `run_20261127_05`  
**Ngày:** 2026-11-27  
**Feature Contract:** `v6_foundation_3` (with `v6_builder_v3_1` ward lifecycle fix)  
**Trạng thái:** ✅ Hoàn thành — Research-only (`V5.5` production & `V5.4` fallback không thay đổi) — Chờ phê duyệt

---

## 1. Tóm tắt theo 7 câu hỏi quyết định (Section 10)

### 1) Room có cải thiện so với CatBoost Phase 2 không?
- **Có (cải thiện nhẹ về MAE/R² và cải thiện rất mạnh về bias).**
- Phase 2 baseline (`depth=6, iterations=220, l2=6, lr=0.05`): MAE `704,859` VND, WAPE `20.77%`, R² `0.4468`, Mean Bias `-137,083` VND.
- Phase 2.2 tuned (`cb_d5_lr05_i300_l2_12`: `depth=5, iterations=300, l2=12, lr=0.05`):
  - `original_expm1`: MAE `703,351` VND (`-0.21%`), WAPE `20.73%`, R² `0.4481`, Bias `-139,581` VND.
  - **`segment_smearing` (Selected):** MAE `703,917` VND (`-0.13%` vs Phase 2), WAPE `20.75%`, **RMSE `915,674`** (giảm `12,934` VND), **R² `0.4622`**, **Mean Bias `-5,960` VND** (giảm **95.7%** bias), Underpred `46.38%` (cân bằng hơn mức `52.0%`), Within ±10% `30.03%`.

### 2) Mini Apartment đã tìm được winner chưa?
- **Chưa — giữ nguyên `NO_CLEAR_WINNER`.**
- Sau tuning: `phase2_ridge_baseline` (`alpha=30.0`, MAE `903,111`, WAPE `18.21%`, R² `0.4522`) và `phase2_cb_baseline` (MAE `909,784`, WAPE `18.34%`, R² `0.4379`, Within ±20% `66.86%`) chỉ chênh nhau **0.74%** về MAE (nhỏ hơn nhiều so với std `61k–75k` VND).
- `segment_smearing` và `conditional_smearing` giảm bias cho cả Ridge (`-5,658` VND) và CatBoost (`-203` VND), nhưng không tạo ra khoảng cách đủ rõ để chọn một winner duy nhất, đồng thời XGBoost multi-seed chưa đánh giá được do thiếu Python 3.11.9.

### 3) Apartment đã giảm high-price tail underprediction chưa?
- **Có — giảm đáng kể ở nhóm 12–20M và ≥15M, nhưng nhóm >20M vẫn còn hạn chế.**
- Tuning Ridge `alpha=10.0` (`ridge_a10`) giảm MAE tổng thể từ `2,083,735` → `2,074,692` VND, giảm bias từ `-476,194` → `-424,688` VND.
- Áp dụng **`conditional_smearing`** (ước lượng hoàn toàn trên training fold):
  - **Tổng thể:** Bias giảm từ `-424,688` → **`-6,944` VND**; RMSE giảm `3,414,835` → `3,380,563`; R² tăng `0.5551` → `0.5601` (MAE tổng thể tăng nhẹ `2,074,692` → `2,114,722`, +1.9%).
  - **Nhóm 12–20M VND:** MAE giảm `3.64M` → **`3.42M`**, Bias `-2.36M` → **`-1.59M`**, Underpred `79.6%` → **`70.7%`**.
  - **Nhóm Top 10% (≥15M VND):** MAE giảm `6.41M` → **`5.82M`** (so với `7.23M` của CatBoost Phase 2), Bias `-6.03M` → **`-5.09M`**, Underpred `89.4%` → **`84.5%`** (so với `94.0%–96.4%` của CatBoost).
  - **Nhóm >20M VND (~5.7 mẫu/fold):** Vẫn còn underpred **`93.0%`** (bias `-9.48M` VND) do cỡ mẫu quá mỏng và thiếu đặc trưng cao cấp (nội thất hạng sang, tầng, view, dịch vụ tòa nhà).
  - Lưu ý: `CatBoost Quantile (alpha=0.60)` cho kết quả kém hơn Ridge (`≥15M` MAE `7.03M`, underpred `92.2%`).

### 4) House CatBoost có cải thiện bias không?
- **Có thể giảm bias bằng smearing nhưng đánh đổi MAE/overprediction — chưa đủ tốt để promote.**
- `phase2_cb_baseline` (`original_expm1`) vẫn có MAE thấp nhất (`4,487,970` VND, WAPE `42.11%`, R² `0.2150`, Bias `-2,010,666` VND); 4 cấu hình tuning mới không vượt qua được MAE của baseline.
- `segment_smearing` giảm Mean Bias từ `-2,010,666` → **`-216,577` VND** (-89.2%) và tăng R² lên `0.2732`, **nhưng** làm MAE tăng từ `4.49M` → **`4.68M`** (+4.3%) và tỷ lệ overprediction vọt lên **`65.50%`** (do hệ số smearing lớn ~1.20 đẩy giá các nhà tầm trung lên quá cao).
- Nguyên nhân gốc rễ là dataset thiếu đặc trưng vật lý cốt lõi của nhà nguyên căn (mặt tiền/hẻm, số tầng thực, diện tích xây dựng vs đất, tình trạng cải tạo) nên giữ **Tentative / Research-only**.

### 5) XGBoost có đem lại lợi ích thực tế không?
- **Chưa thể xác minh trong môi trường hiện tại (`UNAVAILABLE`).**
- Trên máy hiện chỉ có `Python 3.14.10` (`D:\DevTools\Python\python.exe`) không cài đặt `xgboost`; môi trường `Python 3.11.9` trước đây không tồn tại trên hệ thống (`py -0p`, `where.exe python`, tìm kiếm trên `C:\` và `D:\`). Theo ràng buộc không sửa Python global và không tự tạo kết quả thay thế, XGBoost được ghi nhận `UNAVAILABLE` trong `XGBOOST_SUPPLEMENTARY_RESULTS.csv`.

### 6) Những candidate nào đủ điều kiện sang bước integration readiness?
- **Đủ điều kiện (2/4 phân khúc):**
  1. **Phòng trọ (`room`):** `CatBoost (cb_d5_lr05_i300_l2_12)` + `segment_smearing` (`MAE 703,917`, `WAPE 20.75%`, `CV 3.45%`, `Bias -5,960`).
  2. **Căn hộ chung cư (`apartment`):** `Ridge (alpha=10.0)` + `conditional_smearing` (`MAE 2,114,722`, `WAPE 23.88%`, `Bias -6,944`) — **với điều kiện** UI/API phải gắn cảnh báo độ tin cậy cho phân khúc giá cao `> 20M VND`.
- **Chưa đủ điều kiện (2/4 phân khúc):**
  3. **Căn hộ mini (`mini_apartment_g1`):** `NO_CLEAR_WINNER`.
  4. **Nhà nguyên căn (`house`):** `TENTATIVE_NOT_READY_FOR_INTEGRATION` (`WAPE 42.11%`, `R² 0.215`).

### 7) Những vấn đề nào vẫn cần xử lý?
1. **House & Apartment >20M thiếu feature vật lý** (mặt tiền/ngõ, số tầng, nội thất cao cấp, tòa nhà cụ thể) → không thể khắc phục chỉ bằng tuning hoặc smearing.
2. **XGBoost multi-seed benchmark** cần chạy bổ sung nếu khôi phục được wheel/env Python 3.11.9 (đặc biệt để phân định `mini_apartment_g1`).
3. **Final Holdout Evaluation (Phase 3 / Integration Readiness):** Phase 2.2 tuyệt đối không dùng tập final test để chọn model; bước kế tiếp (nếu được duyệt) mới đánh giá một lần duy nhất trên final holdout cho `room` và `apartment` so với `V5.5` production.

---

## 2. Tổng hợp các Artifacts & Reports đã tạo

### Thư mục báo cáo: `ml/reports/v6_phase2_2/run_20261127_05/`
- `WARD_LIFECYCLE_FIX_REPORT.md` — Chi tiết nguyên nhân, diff và regression test cho `V6FeatureBuilderV31`
- `XGBOOST_SUPPLEMENTARY_RESULTS.csv` — Trạng thái `UNAVAILABLE` do thiếu Python 3.11.9
- `HYPERPARAMETER_RESULTS.csv` — Kết quả 5-seed × 3-fold tuning cho 4 phân khúc
- `SMEARING_COMPARISON.csv` — So sánh `original_expm1`, `global_smearing`, `segment_smearing`, `conditional_smearing`, `log_linear_calib_smearing`, `catboost_quantile_q60`
- `HIGH_PRICE_TAIL_ANALYSIS.csv` — Phân tích chi tiết nhóm giá cao cho `apartment` và `house`
- `MODEL_SELECTION_RESULTS.json` — Quyết định chọn model từng phân khúc
- `PROTECTION_AUDIT.json` — Kết quả kiểm tra SHA256: **PASS (84/84 files, 0 mismatches)**
- `V6_PHASE2_2_FINAL_REPORT.md` — Báo cáo này

### Code & Tests mới (không sửa Foundation v3)
- `ml/features/v6_builder_v3_1.py` — Versioned builder sửa `fit_full()` dùng `ward_verified`
- `tests/test_v6_builder_v3_1.py` — Regression tests (23/23 tests PASS cùng `test_v6_builder.py`, `test_v6_feature_contract.py`, `test_v6_group_oof.py`)

### Candidate Artifacts mới (`research_only=true`): `models/candidates/v6_phase2_2/run_20261127_05/`
- `room_catboost_v6_phase2_2.pkl` + `room_candidate_metadata.json`
- `apartment_ridge_v6_phase2_2.pkl` + `apartment_candidate_metadata.json`
- `house_catboost_v6_phase2_2.pkl` + `house_candidate_metadata.json` *(tentative)*

---

**Dừng tại đây và chờ phê duyệt của người dùng trước khi thực hiện bất kỳ bước tiếp theo nào.**
