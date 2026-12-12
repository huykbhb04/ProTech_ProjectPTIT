# V6 Four-Algorithm Comparison (CatBoost, XGBoost, LightGBM, TabPFN)

**Mục đích:** Tổng hợp đối chiếu 4 thuật toán trên `clean_dataset_v6_trusted.csv` (`3,227` dòng, SHA256 `DAB50488...`), contract `v6_foundation_3`, target `log1p(price_vnd)` → `expm1` (trừ Ridge reference dùng `conditional_smearing`).

> **Quy ước so sánh quan trọng:**
> - **Không coi kết quả 1 seed tương đương với 5 seeds.**
> - **CatBoost (Phase 3)** và **TabPFN (V6 experiment)** mới chạy **1 seed (`20261126`) × 3 folds = 3 evals** trên `development` partition của `V6_PHASE2_SPLIT_MANIFEST.json`.
> - **XGBoost (Phase 4)** chạy **5 seeds × 3 folds = 15 evals** trên cùng `development` partition cố định (`20261126`) với `V6FeatureBuilderV31`.
> - **LightGBM (Phase 2.1)** chạy **5 seeds × 3 folds = 15 evals** (`COMPATIBLE_WITH_LIMITATIONS`: re-split outer dev theo từng seed, dùng `V6FeatureBuilder` v3 vốn tương đương `V6FeatureBuilderV31` trong `fit_transform_oof`/`transform`).
> - **Ridge** chỉ ghi chú làm baseline/reference cho **Apartment**, không tính là thuật toán thứ năm.

---

## 1. Room (`Phòng trọ`)

| Algorithm | Mean MAE (VNĐ) | Mean WAPE | Mean RMSE (VNĐ) | Mean $R^2$ | Mean Bias (VNĐ) | Std MAE (VNĐ) | Evals | Seeds | Evidence Source | Tương thích V6 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---|
| **CatBoost** *(baseline)* | 692,810 | 20.49% | 918,494 | 0.4487 | -136,895 | 21,684 | 3 | 1 | `ml/research/phase3/fold_metrics.csv` | `FULLY_COMPATIBLE` (`v6_builder_v3_1`) |
| **CatBoost** *(tuned `d4_i500_l10`)* | **686,832** | **20.32%** | **910,001** | **0.4589** | **-122,814** | **17,711** | 3 | 1 | `ml/research/phase3/fold_metrics.csv` | `FULLY_COMPATIBLE` (`v6_builder_v3_1`) |
| **XGBoost** *(Phase 2 cfg)* | 701,491 | 20.75% | 928,045 | 0.4373 | -137,245 | 18,450 | 15 | 5 | `ml/research/phase4/run_01/fold_results.csv` | `FULLY_COMPATIBLE` (`v6_builder_v3_1`) |
| **LightGBM** *(Phase 2 cfg)* | 720,869 | 21.24% | 953,976 | 0.4159 | -120,288 | 30,239 | 15 | 5 | `ml/reports/v6_phase2_1/run_20261127_04/MULTI_SEED_FOLD_RESULTS.csv` | `COMPATIBLE_WITH_LIMITATIONS` |
| **TabPFN** *(v2.2.1)* | 712,512 | 21.07% | 937,334 | 0.4260 | -140,337 | 30,789 | 3 | 1 | `ml/reports/V6_TABPFN_V6_EXPERIMENT.json` | `FULLY_COMPATIBLE` (`v6_builder_v3_1`) |

*(Ghi chú: Trên `seed=20261126` 3 folds, XGBoost đạt `703,121` MAE, LightGBM đạt `722,468` MAE; CatBoost đều vượt cả hai).*

---

## 2. Mini Apartment (`Căn hộ mini`)

| Algorithm | Mean MAE (VNĐ) | Mean WAPE | Mean RMSE (VNĐ) | Mean $R^2$ | Mean Bias (VNĐ) | Std MAE (VNĐ) | Evals | Seeds | Evidence Source | Tương thích V6 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---|
| **CatBoost** *(baseline)* | 870,547 | 17.79% | 1,354,478 | 0.4678 | -163,505 | 73,576 | 3 | 1 | `ml/research/phase3/fold_metrics.csv` | `FULLY_COMPATIBLE` (`v6_builder_v3_1`) |
| **CatBoost** *(tuned `d6_i800_l10`)* | **865,872** | **17.70%** | **1,345,741** | **0.4747** | -139,013 | 85,649 | 3 | 1 | `ml/research/phase3/fold_metrics.csv` | `FULLY_COMPATIBLE` (`v6_builder_v3_1`) |
| **XGBoost** *(Phase 2 cfg)* | 885,272 | 18.08% | 1,361,186 | 0.4622 | **-94,126** | **51,913** | 15 | 5 | `ml/research/phase4/run_01/fold_results.csv` | `FULLY_COMPATIBLE` (`v6_builder_v3_1`) |
| **LightGBM** *(Phase 2 cfg)* | 931,968 | 18.79% | 1,424,465 | 0.4191 | -172,894 | 75,257 | 15 | 5 | `ml/reports/v6_phase2_1/run_20261127_04/MULTI_SEED_FOLD_RESULTS.csv` | `COMPATIBLE_WITH_LIMITATIONS` |
| **TabPFN** | `NOT_VERIFIED` | `NOT_VERIFIED` | `NOT_VERIFIED` | `NOT_VERIFIED` | `NOT_VERIFIED` | `NOT_VERIFIED` | 0 | 0 | Không chạy trong `V6_TABPFN_V6_EXPERIMENT.json` | `NOT_VERIFIED` |

*(Ghi chú: Trên cùng `seed=20261126` 3 folds, XGBoost đạt `886,537` MAE, LightGBM đạt `888,288` MAE, đều sát và hơi kém CatBoost baseline `870,547`; nhưng XGBoost có độ ổn định đa seed tốt hơn với `Std MAE = 51,913`).*

---

## 3. Apartment (`Căn hộ chung cư`)

| Algorithm | Mean MAE (VNĐ) | Mean WAPE | Mean RMSE (VNĐ) | Mean $R^2$ | Mean Bias (VNĐ) | Std MAE (VNĐ) | Evals | Seeds | Evidence Source | Tương thích V6 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---|
| **CatBoost** *(baseline)* | 2,221,220 | 25.01% | 3,752,064 | 0.4795 | -583,795 | 82,577 | 3 | 1 | `ml/research/phase3/fold_metrics.csv` | `FULLY_COMPATIBLE` (`v6_builder_v3_1`) |
| **XGBoost** *(Phase 2 cfg)* | 2,317,975 | 26.10% | 3,861,593 | 0.4490 | -488,760 | **59,334** | 15 | 5 | `ml/research/phase4/run_01/fold_results.csv` | `FULLY_COMPATIBLE` (`v6_builder_v3_1`) |
| **LightGBM** *(Phase 2 cfg)* | 2,216,196 | 25.02% | 3,693,744 | 0.4942 | **-440,871** | 195,153 | 15 | 5 | `ml/reports/v6_phase2_1/run_20261127_04/MULTI_SEED_FOLD_RESULTS.csv` | `COMPATIBLE_WITH_LIMITATIONS` |
| **TabPFN** *(v2.2.1)* | **2,187,356** | **24.62%** | **3,630,874** | **0.5043** | -500,521 | 177,768 | 3 | 1 | `ml/reports/V6_TABPFN_V6_EXPERIMENT.json` | `FULLY_COMPATIBLE` (`v6_builder_v3_1`) |

- **Ridge Reference (`ridge_a10` + `conditional_smearing`):** MAE **`2,114,722`**, WAPE **`23.88%`**, RMSE **`3,380,563`**, $R^2$ **`0.5601`**, Bias **`-6,944`**, Std MAE `187,543` (`15` evals, `5` seeds — `ml/reports/v6_phase2_2/run_20261127_05/SMEARING_COMPARISON.csv`). *Cả 4 thuật toán phi tuyến trên `v6_foundation_3` hiện đều chưa vượt được Ridge reference này.*

---

## 4. House (`Nhà nguyên căn`)

| Algorithm | Mean MAE (VNĐ) | Mean WAPE | Mean RMSE (VNĐ) | Mean $R^2$ | Mean Bias (VNĐ) | Std MAE (VNĐ) | Evals | Seeds | Evidence Source | Tương thích V6 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---|
| **CatBoost** *(baseline)* | 4,561,138 | 43.18% | 9,229,033 | 0.1921 | -2,069,223 | 252,083 | 3 | 1 | `ml/research/phase3/fold_metrics.csv` | `FULLY_COMPATIBLE` (`v6_builder_v3_1`) |
| **CatBoost** *(tuned `d5_i500_l15`)* | **4,526,739** | **42.85%** | 9,170,996 | 0.2023 | -2,144,491 | 274,483 | 3 | 1 | `ml/research/phase3/fold_metrics.csv` | `FULLY_COMPATIBLE` (`v6_builder_v3_1`) |
| **XGBoost** *(Phase 2 cfg)* | 4,568,307 | 43.25% | **9,098,558** | **0.2148** | -1,790,382 | 283,696 | 15 | 5 | `ml/research/phase4/run_01/fold_results.csv` | `FULLY_COMPATIBLE` (`v6_builder_v3_1`) |
| **LightGBM** *(Phase 2 cfg)* | 4,668,125 | 43.84% | 9,215,983 | 0.2109 | **-1,758,554** | 279,493 | 15 | 5 | `ml/reports/v6_phase2_1/run_20261127_04/MULTI_SEED_FOLD_RESULTS.csv` | `COMPATIBLE_WITH_LIMITATIONS` |
| **TabPFN** | `NOT_VERIFIED` | `NOT_VERIFIED` | `NOT_VERIFIED` | `NOT_VERIFIED` | `NOT_VERIFIED` | `NOT_VERIFIED` | 0 | 0 | Không chạy trong `V6_TABPFN_V6_EXPERIMENT.json` | `NOT_VERIFIED` |

---

## 5. Kết luận cuối

1. **Thuật toán tốt nhất theo từng segment (trên bằng chứng hiện có):**
   - **Room:** **CatBoost** (`686,832` MAE ở Phase 3 1-seed; `703,917` với `segment_smearing` ở Phase 2.2 15-evals).
   - **Mini Apartment:** **CatBoost** nhỉnh hơn về MAE (`865.9k–870.5k`, 1-seed) nhưng **XGBoost** sát nút trên 15-evals (`885.3k`, Bias `-94.1k`, Std thấp `51.9k`). Chưa có khoảng cách thắng rõ ràng.
   - **Apartment:** **Ridge reference** (`2,114,722` MAE, `R²=0.5601`, Bias `-6,944`) vẫn tốt nhất; trong 4 thuật toán ML, TabPFN (`2,187,356`, 1-seed, latency `54.1 ms/row`) nhỉnh hơn nhẹ so với LightGBM (`2,216,196`) và CatBoost (`2,221,220`).
   - **House:** Cả 3 thuật toán đã thử (`CatBoost`, `XGBoost`, `LightGBM`) đều yếu (`WAPE ~43%`, `R² ~0.19–0.21`, Bias `-1.76M` đến `-2.14M`).

2. **Thuật toán ổn định nhất (trên các chuỗi 15-evals hiện có):**
   - **Room & Apartment:** **XGBoost** có `Std MAE` giữa các eval thấp nhất (`18,450` ở Room; `59,334` ở Apartment — nhưng lưu ý Phase 4 cố định dev set `20261126`, trong khi Phase 2.1 LightGBM re-split outer dev nên std cao hơn tự nhiên).
   - **Mini Apartment:** **XGBoost** (`Std MAE = 51,913`, CV `5.86%`).

3. **Segment cần tối ưu tiếp trong Phase 5:**
   - **Mini Apartment** (giải quyết thế cân bằng giữa CatBoost & XGBoost, xem xét chiến lược dữ liệu/feature).
   - **House** và **Apartment (>20M tail)** (nút thắt nằm ở thiếu đặc trưng vật lý và `project_tier` — cần nâng cấp dữ liệu/contract `v6_foundation_4`, không phải chỉ tuning hyperparameter).

4. **Segment nên giữ nguyên:**
   - **Room** (đã `READY` ở production; chỉ cần kiểm chứng multi-seed `d4_i500_l10 + segment_smearing` nếu muốn thay `cb_d5_lr05_i300_l2_12`).
   - **Apartment** giữ **Ridge reference** (`READY_WITH_TAIL_LIMITATION`) cho tới khi có `project_tier`.

5. **Giới hạn khiến chưa thể kết luận tuyệt đối:**
   - Khác số seed giữa Phase 3 / TabPFN (**1 seed**, `3` evals) và Phase 2.1 / Phase 4 (**5 seeds**, `15` evals), và khác cách re-split outer dev giữa Phase 2.1 (LightGBM) vs Phase 4 (XGBoost fixed dev).
   - **TabPFN** chưa có kết quả V6 cho `Mini Apartment` và `House` (`NOT_VERIFIED`).
   - Chưa có **Temporal Validation** (dữ liệu mới có 1 mốc crawl chính).
