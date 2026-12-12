# XGBoost Phase 4 Multi-Seed Benchmark Summary

## 1. Trạng thái thực thi
- **Trạng thái:** **PASS** (`status: COMPLETED`)
- **Số evaluation hoàn thành:** **60 / 60** (`4 segments × 5 seeds × 3 grouped folds`)
- **Seeds:** `42, 2025, 2026, 7777, 20261126` (`GroupKFold(n_splits=3)`)
- **Tổng thời gian huấn luyện (`training_seconds`):** **8.04 giây** (cho cả 60 lần fit)
- **Kiểm tra dự đoán bất thường:** `0` giá trị âm, `0` giá trị 0, `0` giá trị non-finite.

---

## 2. Xác nhận tính hợp lệ & Bảo vệ dữ liệu
- **Dataset:** `data/processed/clean_dataset_v6_trusted.csv` (SHA256: `dab50488d8ecee71278c2bc045b833a7b07e06f8dbb7463bf0dc54b1a9146903`)
- **Feature contract & builder:** `v6_foundation_3` (`V6_FOUNDATION_CONTRACT`) và `v6_builder_v3_1` (`V6FeatureBuilderV31`)
- **Split manifest:** `ml/reports/v6_phase2/run_20261127_03/V6_PHASE2_SPLIT_MANIFEST.json` (`seed=20261126`, `test_size=0.2`)
- **Final holdout protection:** `final_holdout_used: false` trên toàn bộ 60 dòng kết quả; kiểm tra giao nhau `development` vs `final_test` = `0`.
- **Kiểm soát leakage:** `fit_transform_oof()` chỉ chạy trên training fold (OOF 5-fold nội bộ), `transform()` chạy trên validation fold; `Pipeline` (`SimpleImputer` + `OneHotEncoder`) chỉ fit trên `train_x`; kiểm tra overlap nhóm train/valid = `0`.

---

## 3. Kết quả XGBoost theo từng segment (15 evaluations / segment)

| Segment | Mean MAE (VNĐ) | Std MAE (VNĐ) | Mean WAPE | Mean RMSE (VNĐ) | Mean $R^2$ | Mean Bias (VNĐ) | ±10% | ±20% | ±30% |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Room** | 701,491 | 18,450 | 20.75% | 928,045 | 0.4373 | -137,245 | 30.25% | 55.50% | 74.61% |
| **Mini Apartment** | 885,272 | 51,913 | 18.08% | 1,361,186 | 0.4622 | -94,126 | 38.72% | 67.19% | 83.47% |
| **Apartment** | 2,317,975 | 59,334 | 26.10% | 3,861,593 | 0.4490 | -488,760 | 32.24% | 52.93% | 69.82% |
| **House** | 4,568,307 | 283,696 | 43.25% | 9,098,558 | 0.2148 | -1,790,382 | 18.34% | 35.67% | 50.84% |

### Best / Worst Fold theo từng segment

| Segment | Best Fold (Seed / Fold) | Best MAE | Worst Fold (Seed / Fold) | Worst MAE |
|---|---|---:|---|---:|
| **Room** | Seed `2026` / Fold `0` | 683,987 | Seed `7777` / Fold `2` | 726,944 |
| **Mini Apartment** | Seed `20261126` / Fold `0` | 826,410 | Seed `42` / Fold `2` | 961,079 |
| **Apartment** | Seed `7777` / Fold `2` | 2,226,248 | Seed `20261126` / Fold `0` | 2,390,456 |
| **House** | Seed `2025` / Fold `1` | 4,224,251 | Seed `42` / Fold `2` | 5,022,964 |

---

## 4. Đánh giá độ ổn định giữa các seed

| Segment | Seed `42` | Seed `2025` | Seed `2026` | Seed `7777` | Seed `20261126` | CV (Std/Mean) | Nhận xét |
|---|---:|---:|---:|---:|---:|---:|---|
| **Room** | 701,527 | 700,302 | 700,774 | 701,733 | 703,121 | **2.63%** | Rất ổn định |
| **Mini Apartment** | 890,836 | 878,980 | 883,866 | 886,142 | 886,537 | **5.86%** | Seed ổn định; biến động đến từ chênh lệch giữa 3 folds |
| **Apartment** | 2,318,233 | 2,315,137 | 2,329,167 | 2,306,130 | 2,321,209 | **2.56%** | Rất ổn định giữa seed; fold 0 chịu ảnh hưởng đuôi giá cao (`R²=0.2970`) |
| **House** | 4,598,276 | 4,502,703 | 4,585,088 | 4,558,543 | 4,596,925 | **6.21%** | Biến động lớn nhất (fold 2 MAE `5.02M`), nhiều outlier nhà giá cao |

*(Lưu ý: cả 5 seeds chạy trên cùng `development` partition cố định của manifest `20261126` và cùng 3 `GroupKFold`, nên phương sai giữa các seed phản ánh độ ổn định của `GroupOOFConfig` + `XGBRegressor` random state).*

---

## 5. Kết luận
- **Lợi thế:** XGBoost đạt kết quả cạnh tranh ở **Mini Apartment** (`885,272` MAE, WAPE `18.08%`, ±20% `67.19%`, Bias `-94,126`) và **House** (`RMSE 9,098,558`, $R^2$ `0.2148`, Bias `-1.79M`).
- **Không có lợi thế:** Kém hơn CatBoost ở **Room** (`701.5k` vs CatBoost `686.8k–692.8k`) và kém hơn cả CatBoost lẫn Ridge ở **Apartment** (`2,318k` vs CatBoost `2,221k` / Ridge `2,115k`).
- **Định hướng Phase 5:** Đủ cơ sở đưa XGBoost vào đối chiếu chính thức ở Phase 5 (đặc biệt để đánh giá/tuning cho **Mini Apartment** nếu cần). Không tự đề xuất promotion production từ kết quả baseline này.

*Nguồn dữ liệu:* `ml/research/phase4/run_01/fold_results.csv`, `ml/research/phase4/run_01/experiment_metadata.json`.
