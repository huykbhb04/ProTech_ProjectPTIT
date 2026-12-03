# Phase 5.0 — Mini Apartment Targeted Optimization Report

Date: 2026-12-02  
Status: **COMPLETED — RESEARCH ONLY (75/75 EVALUATIONS PASS, NO PROMOTION)**

## 1. Execution & Integrity Verification

- **Environment:** `ai_service/.venv/Scripts/python.exe` (Python `3.11.9`, `scikit-learn 1.6.1`, `catboost 1.2.10`, `xgboost 3.2.0`)
- **Command:** `.\.venv\Scripts\python.exe ml\research\phase5\run_mini_apartment_optimization.py --output-root ml\research\phase5\run_01`
- **Output directory:** `ml/research/phase5/run_01/` (`fold_results.json`, `fold_results.csv`, `summary.csv`)
- **Dataset:** `data/processed/clean_dataset_v6_trusted.csv` (SHA256: `dab50488d8ecee71278c2bc045b833a7b07e06f8dbb7463bf0dc54b1a9146903`)
- **Contract & Builder:** `v6_foundation_3` & `v6_builder_v3_1` (`V6FeatureBuilderV31`)
- **Segment & Split:** `mini_apartment_g1` / `Căn hộ mini` (`425` development rows from `V6_PHASE2_SPLIT_MANIFEST.json`, `GroupKFold(n_splits=3)`, `5` seeds `42, 2025, 2026, 7777, 20261126`)
- **Total evaluations:** **75 / 75** (`0` missing/NaN values, total training time `70.43s`)
- **Final holdout protection:** `final_holdout_used: false` (no production, contract, dataset, manifest, or registry asset was modified).

---

## 2. Results Summary (15 evaluations per configuration = 5 seeds × 3 folds)

| Model | Mean MAE (VNĐ) | Std MAE (VNĐ) | CV (%) | Mean WAPE | Mean RMSE (VNĐ) | Mean $R^2$ | Mean Bias (VNĐ) | Underpred (%) | ±10% | ±20% | ±30% | Avg Fit (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **`cat_d6`** | **861,155** | 75,496 | 8.77% | **17.60%** | **1,344,081** | **0.4760** | -135,150 | 52.02% | 39.42% | 67.98% | **83.89%** | 1.94 |
| **`cat_d5`** | 863,203 | 80,235 | 9.29% | 17.65% | 1,344,566 | 0.4758 | -140,255 | 53.43% | 39.33% | 68.91% | 83.23% | 0.94 |
| **`cat_d7`** | 870,450 | 63,202 | 7.26% | 17.79% | 1,362,511 | 0.4614 | -162,189 | 52.07% | **39.90%** | **69.34%** | 82.86% | 1.56 |
| **`xgb_deep`** | 885,272 | **51,913** | **5.86%** | 18.08% | 1,361,186 | 0.4622 | -94,126 | 50.51% | 38.72% | 67.19% | 83.47% | 0.15 |
| **`xgb_base`** | 906,033 | 56,772 | 6.27% | 18.51% | 1,392,839 | 0.4371 | **-67,925** | **50.47%** | 37.96% | 66.90% | 83.66% | **0.10** |

---

## 3. Seed & Fold Stability Analysis

| Model | Seed `42` | Seed `2025` | Seed `2026` | Seed `7777` | Seed `20261126` | Fold `0` | Fold `1` | Fold `2` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **`cat_d6`** | 863,396 | 855,216 | 860,357 | 860,933 | 865,872 | 798,353 | 823,065 | 962,047 |
| **`cat_d5`** | 868,439 | 860,172 | 859,415 | 858,184 | 869,805 | 796,179 | 822,149 | 971,281 |
| **`cat_d7`** | 874,876 | 872,722 | 867,974 | 862,468 | 874,208 | 826,441 | 829,018 | 955,890 |
| **`xgb_deep`** | 890,836 | 878,980 | 883,866 | 886,142 | 886,537 | 831,559 | 873,118 | 951,140 |
| **`xgb_base`** | 905,669 | 907,700 | 907,360 | 906,250 | 903,184 | 846,436 | 894,027 | 977,634 |

- **Between-seed stability:** Rất ổn định ở cả 5 cấu hình (chênh lệch mean MAE giữa các seed dưới ~`15k VNĐ`) do chạy trên cùng fixed development partition (`20261126`).
- **Between-fold variance:** Nguồn biến động chính nằm ở **Fold 2** (MAE `951k–978k` so với `796k–846k` ở Fold 0). `xgb_deep` có `Std MAE` giữa các fold thấp nhất (`51,913`, CV `5.86%`) và bias gần 0 hơn (`-94,126`), trong khi `cat_d6` dẫn đầu về MAE (`861,155`), WAPE (`17.60%`), RMSE (`1,344,081`) và $R^2$ (`0.4760`).

---

## 4. Decision & Next Step (No Production Promotion)

- **Research finding:** Trên fixed development folds của `mini_apartment_g1`, **`cat_d6`** (`depth=6, iterations=800, lr=0.03, l2=10`) đạt MAE thấp nhất (`861,155` VNĐ), vượt `cat_d5` (`863,203`), `cat_d7` (`870,450`), `xgb_deep` (`885,272`) và `xgb_base` (`906,033`).
- **Production status:** **Giữ nguyên `NOT_READY` (không tự ý promote).** Cần giữ nguyên trạng thái cho đến khi có quyết định đánh giá bổ sung (như kiểm chứng Duan smearing / đối chiếu với Ridge trên cùng fixed dev set hoặc đánh giá holdout có kiểm soát).

---

## 5. Phase 5.1 — Result Validation & Reliability Analysis

### 5.1 Completeness & Integrity Check
- `ml/research/phase5/run_01/fold_results.csv`: **75/75 evaluations** (`5 seeds × 3 folds × 5 models`), **75 unique `(seed, fold, model)` keys**, **0 missing/NaN values**, **0 duplicates**.
- `final_holdout_used: false` (giữ nguyên isolation của `final_test`).

### 5.2 Paired MAE Comparison (`cat_d6` vs Competitors, n = 15 pairs)

Số lần đứng hạng #1 (MAE thấp nhất trong 5 model) trên 15 cặp `(seed, fold)`: `cat_d6` **5/15**, `cat_d5` **5/15**, `xgb_deep` **3/15**, `cat_d7` **2/15**, `xgb_base` **0/15** (mean rank: `cat_d6` `2.067` vs `cat_d5` `2.267` vs `cat_d7` `2.667` vs `xgb_deep` `3.067` vs `xgb_base` `4.933`).

| Paired Comparison (`cat_d6 - other`) | `cat_d6` Wins | Mean Diff (VNĐ) | Mean % Diff | Paired Std (VNĐ) | Paired t-stat | Min Diff (VNĐ) | Max Diff (VNĐ) |
|---|---:|---:|---:|---:|---:|---:|---:|
| `cat_d6` vs `cat_d5` | 8 / 15 | -2,048 | -0.19% | 9,693 | -0.818 | -27,846 | +9,727 |
| `cat_d6` vs `cat_d7` | 10 / 15 | -9,294 | -1.15% | 18,465 | -1.949 | -48,714 | +22,088 |
| `cat_d6` vs `xgb_deep` | 11 / 15 | -24,117 | -2.85% | 30,609 | -3.052 | -67,330 | +28,698 |
| `cat_d6` vs `xgb_base` | 15 / 15 | -44,877 | -5.07% | 26,479 | -6.564 | -89,119 | -5,066 |

### 5.3 Fold Dependence & Variance Decomposition

| Model | Fold 0 Mean MAE | Fold 1 Mean MAE | Fold 2 Mean MAE | Between-Seed Std (Range) | Between-Fold Std (Range) |
|---|---:|---:|---:|---:|---:|
| `cat_d6` | 798,353 | 823,065 | 962,047 | 3,976 (10,656) | 88,244 (163,693) |
| `cat_d5` | 796,179 | 822,149 | 971,281 | 5,471 (11,621) | 94,495 (175,102) |
| `cat_d7` | 826,441 | 829,018 | 955,890 | 5,213 (12,408) | 74,005 (129,449) |
| `xgb_deep` | 831,559 | 873,118 | 951,140 | 4,327 (11,857) | 60,710 (119,581) |
| `xgb_base` | 846,436 | 894,027 | 977,634 | 1,792 (4,517) | 66,418 (131,198) |

- **Phụ thuộc theo fold:** Lợi thế trung bình của `cat_d6` so với `cat_d5` (`-2,048` VNĐ) **phụ thuộc hoàn toàn vào Fold 2**: `cat_d6` chỉ thắng `2/5` seed ở Fold 0 (`+2,174` VNĐ) và `2/5` seed ở Fold 1 (`+916` VNĐ), nhưng thắng `4/5` seed ở Fold 2 (`-9,234` VNĐ). Ngược lại, so với `xgb_deep`, `cat_d6` thắng tuyệt đối `5/5` ở Fold 0 (`-33,206` VNĐ) và `5/5` ở Fold 1 (`-50,052` VNĐ), nhưng thua `1/5` ở Fold 2 (`+10,906` VNĐ).
- **Biến động seed vs fold:** Độ lệch chuẩn giữa các seed rất nhỏ (`1,792–5,471` VNĐ, ~0.2–0.6% MAE), trong khi độ lệch chuẩn giữa các fold lớn hơn **~14–37 lần** (`60,710–94,495` VNĐ), xác nhận độ khó dữ liệu giữa các group (đặc biệt Fold 2) chi phối phương sai lớn hơn nhiều so với random seed.

### 5.4 Bias & Accuracy Tolerance (`±10%`, `±20%`, `±30%`)
- Tất cả 5 model đều có **bias âm có hệ thống** (`-67,925` đến `-162,189` VNĐ; `underpred_pct` `50.47%–53.43%`) do đặc trưng hồi quy trên `log1p(y)`. `cat_d6` (`-135,150` VNĐ, `52.02%` underpred) tương đương `cat_d5` (`-140,255` VNĐ, `53.43%`), nhẹ hơn `cat_d7` (`-162,189` VNĐ), nhưng thiên lệch âm hơn `xgb_deep` (`-94,126` VNĐ) và `xgb_base` (`-67,925` VNĐ).
- Tỉ lệ dự đoán trong ngưỡng sai số của 3 cấu hình CatBoost gần như tương đương nhau:
  - `±10%`: `cat_d6` `39.42%` vs `cat_d5` `39.33%` vs `cat_d7` `39.90%` (`xgb_deep` `38.72%`, `xgb_base` `37.96%`).
  - `±20%`: `cat_d6` `67.98%` vs `cat_d5` `68.91%` vs `cat_d7` `69.34%` (`xgb_deep` `67.19%`, `xgb_base` `66.90%`).
  - `±30%`: `cat_d6` `83.89%` vs `cat_d5` `83.23%` vs `cat_d7` `82.86%` (`xgb_deep` `83.47%`, `xgb_base` `83.66%`).

### 5.5 Comparison with Phase 3 (Sample-Size Difference Caveat)
- **Khác biệt thiết kế:** Phase 3 (`ml/research/phase3/fold_metrics.csv`) chỉ chạy **1 seed (`20261126`) × 3 folds = 3 evaluations/config**, trong khi Phase 5.0 chạy **5 seeds × 3 folds = 15 evaluations/config** (75 evaluations).
- **Khớp kết quả tái lập:** Ở riêng `seed=20261126`, Phase 5.0 tái lập chính xác tuyệt đối số liệu Phase 3 (`cat_d5` = `d5_i500_l12`: `869,805.33`; `cat_d6` = `d6_i800_l10`: `865,872.49`; `cat_d7` = `d7_i500_l15`: `874,208.26`), so với Phase 3 `baseline` (`870,546.92`).
- **Ý nghĩa khi mở rộng 5 seeds:** Khoảng cách `cat_d6` vs `cat_d5` thu hẹp từ `-3,933` VNĐ (1 seed) xuống còn `-2,048` VNĐ (5 seeds, `t = -0.818`), cho thấy lợi thế nhỏ ở Phase 3 không tạo ra bước nhảy rõ rệt trên đa seed.



### 5.8 Missingness indicators + compact layout prototype

A second bounded experiment evaluated explicit missingness indicators for Room and Mini Apartment, plus the compact layout research feature for Mini. The experiment used 5 seeds × 3 grouped folds, the same development partition, V31 builder and no final holdout.

| Segment | Variant | MAE | RMSE | WAPE | R² | Bias | Within ±20% |
|---|---|---:|---:|---:|---:|---:|---:|
| Room | Baseline `cat_d6` | 689,799 | 913,248 | 20.40% | 0.4549 | -135,211 | 56.77% |
| Room | Missing indicators | 690,826 | 914,806 | 20.43% | 0.4530 | -136,283 | 56.99% |
| Mini Apartment | Baseline `cat_d6` | 861,155 | 1,344,081 | 17.60% | 0.4760 | -135,150 | 67.98% |
| Mini Apartment | Missing indicators | 863,831 | 1,342,032 | 17.66% | 0.4776 | -128,616 | 67.69% |
| Mini Apartment | Missing + layout | **855,264** | **1,323,214** | **17.48%** | **0.4922** | -137,373 | **68.13%** |

Completeness: **75/75 evaluations**, seeds `[42, 2025, 2026, 7777, 20261126]`, folds `[0,1,2]`, `final_holdout_used=false`, dataset hash unchanged.

Decision:

- Room missing indicators: **REJECT**; no meaningful improvement.
- Mini missing indicators alone: **REJECT**; no meaningful improvement.
- Mini missing + layout: **IMPROVED_RESEARCH_ONLY**; approximately 0.68% MAE reduction, with improved RMSE/WAPE/R², but layout coverage remains limited and the feature is inferred from title. It is not production-ready and does not change `v6_foundation_3`.

Research evidence: `ml/research/phase5/missingness_experiment/`.

A bounded research-only feature `unit_layout_type_research` was extracted from `raw_title` without changing `v6_foundation_3` or the production builder. The taxonomy permits `studio_enclosed`, `1n1k`, `2n1k`, `3n1k`, `compact_loft`, and `unknown`; layout does not determine `property_type`.

Coverage on the 425 development rows:

- `unknown`: 314 (73.9%).
- `studio_enclosed`: 69.
- `1n1k`: 24.
- `2n1k`: 12.
- `compact_loft`: 4.
- `3n1k`: 2.
- Known layout coverage: 111/425 (26.1%).

Using the same `cat_d6` configuration, 5 seeds and 3 grouped folds:

| Variant | Mean MAE | Mean RMSE | Mean WAPE | Mean R² | Mean Bias |
|---|---:|---:|---:|---:|---:|
| Baseline | 861,155 | 1,344,081 | 17.60% | 0.4760 | -135,150 |
| + research layout | 859,044 | 1,332,779 | 17.56% | 0.4848 | -141,882 |

Decision: **IMPROVED_RESEARCH_ONLY, NOT_READY_FOR_PROMOTION**.

The gain is small (~0.25% MAE) and layout coverage is only 26.1%; title-derived values remain inferred. This prototype is evidence for collecting structured layout fields, not a production feature or contract change.

Evidence:

- `ml/research/phase5/layout_experiment/layout_experiment.json`
- `ml/research/phase5/layout_experiment/summary.csv`
- `ml/research/phase5/layout_experiment/fold_results.csv`

