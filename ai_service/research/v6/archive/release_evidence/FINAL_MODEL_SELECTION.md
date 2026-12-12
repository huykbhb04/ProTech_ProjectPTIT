# FINAL MODEL SELECTION — Đề Xuất Mô Hình & Kiến Trúc Cuối Cùng Cho Smart PropTech

## 1. Đánh giá 3 câu hỏi kiến trúc cốt lõi

### 1.1 Riêng từng phân khúc (Specialist) vs Dùng chung (Shared) vs Hybrid?
Bằng chứng thực nghiệm trên `clean_dataset_v6_trusted.csv`:
- **Phòng trọ**: **Specialist tốt hơn Shared** (`ml_v6_five_model_benchmark.json`: CatBoost Spec WAPE **20.24%**, R² **0.4809** vs Shared WAPE **21.29%**, R² **0.4472**; `ml_model_comparison_rooms_ccmn_v6.json`: Room-only WAPE **19.16%** vs Shared G1 WAPE **19.56%**).
- **Căn hộ mini**: **Shared với Phòng trọ (G1) hoặc Shared toàn cục tốt hơn Specialist thuần** do mẫu Căn hộ mini ít (~500–600 mẫu). Trên `ml_v6_five_model_benchmark.json`, Shared CatBoost đạt WAPE **19.48%**, R² **0.4881** tốt hơn Spec CatBoost (WAPE **20.68%**, R² **0.4487**). Trên `ml_model_comparison_rooms_ccmn_v6.json`, Shared G1 đạt R² **0.6491**, WAPE **17.31%** (vs Spec **0.5813**, WAPE **18.16%**).
- **Nhà nguyên căn**: **Specialist bắt buộc**, vì cấu trúc giá phụ thuộc `total_floors`, `alley_type`, `is_villa`, `is_business_front` hoàn toàn khác phòng trọ/chung cư.
- **Căn hộ chung cư**: **Specialist với feature `project_tier`** cho R² vượt trội (**0.6509** ở `v5_on_v6` vs **0.4489** ở Shared CatBoost không có `project_tier`).

→ **Kết luận**: Kiến trúc **4 model chuyên biệt theo phân khúc (trong đó `Căn hộ mini` dùng mô hình G1 gộp dữ liệu Phòng trọ + CCMN)** là hợp lý nhất.

### 1.2 Có nên giữ TabPFN v2 Blend (50/50) ở Production không?
So sánh trực tiếp **CatBoost-only vs Blend (50% CatBoost + 50% TabPFN v2)** trên cùng tập test sạch `clean_dataset_v6_trusted.csv` (`v5_on_v6_report.json`):

| Phân khúc | CB-only WAPE / MAE / R² / ±20% | Blend WAPE / MAE / R² / ±20% | Mức cải thiện của TabPFN | Chi phí TabPFN |
|---|---|---|---|---|
| **Phòng trọ** | 18.26% / 623k / 0.5274 / 63.6% | 18.24% / 623k / 0.5387 / 64.4% | -0.02% WAPE, ±10% **giảm** 35.2% → 32.8% | +2.8–9.2s/req GPU (+4s CPU), +60 MB/file |
| **Căn hộ mini (G1)** | 17.66% / 910k / 0.4107 / 71.7% | 17.41% / 897k / 0.4274 / 71.7% | -0.25% WAPE (-13k đ), ±20% không đổi | +73 MB/file, cần GPU CUDA |
| **Căn hộ chung cư** | 22.22% / 2.03M / 0.6509 / 60.5% | 21.90% / 2.00M / 0.6513 / 61.3% | -0.32% WAPE (-28k đ), R² +0.0004 | +50 MB/file, cần GPU CUDA |
| **Nhà nguyên căn** | 46.31% / 5.93M / 0.2530 / 36.2% | 45.00% / 5.76M / 0.2907 / 36.8% | Cả 2 đều kém trên V6 do thiếu tầng & outlier | +52 MB/file |

→ **Kết luận thẳng thắn**: Giá trị biên của TabPFN v2 chỉ đạt **0.02%–0.32% WAPE**, nhưng đánh đổi bằng **độ trễ gấp ~3,000 lần** (2.8–9.2 giây so với ~1 ms), dung lượng model gấp **~100 lần** (239 MB so với ~2 MB), phụ thuộc PyTorch + CUDA, và không hỗ trợ giải thích SHAP trực tiếp. **Không nên giữ TabPFN v2 làm mặc định ở production dài hạn**; chỉ giữ V5.5 hiện tại cho đến khi hoàn thiện pipeline V6 thuần CatBoost/Hybrid.

---

## 2. Đề xuất mô hình cuối cùng cho từng phân khúc

| Phân khúc | Mô hình đề xuất (đích V6) | So sánh với V5.5 Production hiện tại | Lý do lựa chọn |
|---|---|---|---|
| **1. Phòng trọ** | **CatBoost Specialist (`log1p`, V6 + WardGeo + UniDist + OOF)** | V5-on-V6 CB-only đạt **WAPE 18.26%, MAE 623k, R² 0.5274, ±10% 35.2%, ±20% 63.6%** (tốt hơn V5.5: WAPE 19.07%, MAE 648k, R² 0.5026, ±20% 60.3%). | WAPE thấp nhất, nhanh (~1 ms), giải thích SHAP chuẩn, bỏ được TabPFN mà hiệu năng vẫn vượt V5.5. |
| **2. Căn hộ mini** | **CatBoost G1 Shared (`Phòng trọ + CCMN`, `log1p`, V6 + Geo + OOF)** *(theo dõi thêm XGBoost/LightGBM)* | V5.5 G1 đạt **WAPE 16.45%, MAE 831k, R² 0.5520, ±20% 70.7%**; V5-on-V6 G1 CB-only đạt **WAPE 17.66%, ±20% 71.7%**. | Dữ liệu CCMN đơn lẻ nhỏ; gộp G1 giúp ±20% đạt >70%. Cần giữ V5.5/V5.4 tạm thời trước khi chuyển hẳn sang V6 G1 sau khi tinh chỉnh hyperparams. |
| **3. Nhà nguyên căn** | **Giữ V5.5/V5.4 tạm thời**; đích V6 là **CatBoost Specialist + xử lý tầng/outlier (`price <= 45M` hoặc quantile/stratified)** | V5.5 (`v5_2 <=45M`) đạt **WAPE 31.41%, MAE 2.74M, R² 0.3899**; trên V6 raw chưa xử lý đạt **WAPE 41.1%–46.3%**. | **Không promote V6 cho Nhà nguyên căn** ở thời điểm này. Dữ liệu V6 chứa nhà 50–80M/tháng và NaN số tầng làm sụt nghiêm trọng R². |
| **4. Căn hộ chung cư** | **CatBoost Specialist (`log1p` hoặc `MAE` + `project_tier` + Geo + OOF)** *(có thể blend nhẹ hoặc đối chiếu Ridge `log1p`)* | V5-on-V6 CB-only đạt **WAPE 22.22%, MAE 2.03M, R² 0.6509, ±20% 60.5%** (R² tăng mạnh từ **0.5258** của V5.5). Ridge 21-feature cũng rất ổn định (**WAPE 22.68% ± 1.32%, R² 0.5749**). | `project_tier` + dữ liệu sạch V6 đẩy R² từ 0.526 lên **0.651** (+0.125). Bỏ TabPFN giúp giảm độ trễ mà chỉ chênh 0.32% WAPE. |

---

## 3. Ưu điểm, Nhược điểm & Rủi ro còn tồn tại

### Ưu điểm của kiến trúc đề xuất (V6 Unified CatBoost Specialist, không TabPFN)
- **Độ trễ cực thấp**: ~1–5 ms/request trên CPU (giảm từ 2.8–9.2 giây khi bỏ TabPFN), không cần GPU CUDA khi deploy.
- **Nhẹ & dễ bảo trì**: ~2–4 MB cho cả 4 model (so với 239 MB của V5.5), đồng bộ 100% với `shap.TreeExplainer`.
- **Không phụ thuộc dữ liệu giả**: Train trên `clean_dataset_v6_trusted.csv`, giữ missing thật (`NaN` + `unknown` ward).

### Nhược điểm & Rủi ro còn tồn tại
1. **Phân khúc Nhà nguyên căn trên V6 chưa đạt ngưỡng deploy**: Thiếu thông tin `total_floors` thực tế và có outlier nhà mặt phố/biệt thự giá 50–80M/tháng.
2. **Chưa có Temporal Validation**: Toàn bộ dữ liệu trusted hiện mới có 1 ngày crawl chính (`2026-11-25`), chưa kiểm chứng được drift theo thời gian.
3. **Lệch schema tiền xử lý giữa V5.5 và V6 trong `price_api.py`**: Khi chuyển sang V6, bắt buộc phải cập nhật nhánh tiền xử lý trong `price_api.py` để không điền `"Trung tâm {district}"` hay heuristic số tầng/phòng ngủ của V5.
4. **Phân khúc mới/hiếm**: Phường ít mẫu vẫn phải fallback về thống kê cấp Quận (`te_dist_map`, `ppm_dist_map`).

---

## 4. Kiến trúc ML cuối cùng đề xuất cho Smart PropTech (Lộ trình áp dụng an toàn)

```text
Input Request (16 raw fields + title/description)
   │
   ▼
[Segment Router] ──► Phòng trọ       ──► CatBoost V6 Specialist (OOF + WardGeo + UniDist)
                 ──► Căn hộ mini     ──► CatBoost V6 G1 (Phòng trọ + CCMN, OOF + WardGeo)
                 ──► Căn hộ chung cư ──► CatBoost V6 Specialist (+ project_tier + Geo + OOF)
                 ──► Nhà nguyên căn  ──► Giữ CatBoost V5.5 / V5.4 cho tới khi hoàn thiện V6 House (price clip / tier)
   │
   ▼
Output: predicted_price + confidence_interval (Conformal 90% / segment range) + SHAP explanation
```

**Trạng thái hiện tại**: Không thay đổi production trong đợt benchmark này. Production vẫn giữ **V5.5** và fallback **V5.4** như đã kiểm thử an toàn.
