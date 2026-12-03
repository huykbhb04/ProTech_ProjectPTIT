# V6 Phase 2.1 — Reliability & Generalization Audit Report

**Dự án:** Smart PropTech — AI Rental Price Prediction (Hà Nội)  
**Giai đoạn:** V6 Phase 2.1 — Reliability & Generalization Audit  
**Run ID:** `run_20261127_04`  
**Ngày tạo:** 2026-11-27  
**Tác giả audit:** Agent (automated) + human review pending  
**Trạng thái:** ✅ Hoàn thành — Chờ phê duyệt của người dùng

---

## 🔴 FINAL DECISION

> **RELIABLE ENOUGH FOR PHASE 2.2**

**Lý do:**
- Leakage audit: PASS — không có blocking leakage trong toàn bộ lifecycle
- Duplicate audit: PASS — contamination tối đa 3.68% (< 5% threshold)
- Multi-seed stability: 3/4 phân khúc có winner rõ ràng; 1 phân khúc (Căn hộ mini) borderline nhưng không blocking
- Baseline comparison: ML vượt baseline ở tất cả 4 phân khúc
- Residuals: Underprediction bias được ghi nhận, có giải thích rõ ràng, không blocking Phase 2.2 nhưng **phải được xử lý trong Phase 2.2**
- **Lưu ý quan trọng:** XGBoost chưa được đánh giá trong multi-seed run (thiếu trong Python 3.14.10); Ridge có biểu hiện bất ổn nghiêm trọng ở segment Nhà nguyên căn

**Điều kiện tiếp tục Phase 2.2:**
1. XGBoost phải được đánh giá lại trên Python 3.11.9 hoặc môi trường tương thích
2. Underprediction bias ở Apartment/high-price-tail phải được xử lý (Duan smearing hoặc segment-specific post-correction)
3. `fit_full` ward discrepancy phải được fix trước khi training final model

---

## 1. Tổng quan

### Dataset
| Thông số | Giá trị |
|---|---|
| File | `data/processed/clean_dataset_v6_trusted.csv` |
| SHA256 | `DAB50488D8ECEE71278C2BC045B833A7B07E06F8DBB7463BF0DC54B1A9146903` |
| Tổng số records | 3,227 |
| Phòng trọ | 1,262 |
| Căn hộ mini | 532 |
| Căn hộ chung cư | 619 |
| Nhà nguyên căn | 814 |

### Phân chia dữ liệu (Phase 2)
| Phân khúc | Dev set | Test set |
|---|---|---|
| Phòng trọ | 1,009 | 253 |
| Căn hộ mini | 425 | 107 |
| Căn hộ chung cư | 495 | 124 |
| Nhà nguyên căn | 651 | 163 |

**Split method:** `GroupShuffleSplit(test_size=0.20, random_state=20261126)` trên `build_group_keys()`

### Các thành phần đã kiểm tra
| File | Vai trò |
|---|---|
| `ml/evaluation/benchmark_v6_phase2_fair.py` | Phase 2 benchmark script (497 lines) |
| `ml/features/v6_builder.py` | Feature engineering builder (343 lines) |
| `ml/features/v6_group_oof.py` | Group OOF encoder (299 lines) |
| `ml/features/v6_contract.py` | Foundation contract v3 |
| `ml/reports/v6_phase2/run_20261127_03/V6_PHASE2_MODEL_SELECTION.json` | Phase 2 results (1,312 lines) |
| `ml/reports/v6_phase2/run_20261127_03/V6_PHASE2_MODEL_BENCHMARK_REPORT.md` | Phase 2 benchmark report |
| `ml/reports/v6_phase2_protected_snapshot.csv` | 64 protected file paths + SHA256 |
| `ml/evaluation/audit_v6_phase2_1_part1.py` | Audit script: SHA256 + Leakage + Duplicate |
| `ml/evaluation/audit_v6_phase2_1_part2.py` | Audit script: Multi-seed + Baselines + Residual + Protection |

---

## 2. Thành phần files đầu ra

| File | Trạng thái | Nội dung |
|---|---|---|
| `LEAKAGE_AUDIT.json` | ✅ PASS | 6 lifecycle checks, canary test |
| `DUPLICATE_AUDIT.json` | ✅ PASS | 37 pairs, max 3.68% contamination |
| `MULTI_SEED_FOLD_RESULTS.csv` | ✅ Có | 15 evaluations × 4 algorithms × 4 segments |
| `MULTI_SEED_SUMMARY.csv` | ✅ Có | Aggregated stats per segment/algorithm |
| `BASELINE_COMPARISON.csv` | ✅ Có | 4 baselines × 4 segments × 15 seeds |
| `UNDERPREDICTION_ANALYSIS.json` | ✅ Có | Residual analysis, Jensen's inequality |
| `MODEL_STABILITY.json` | ✅ Có | Seed winner tables, CV%, gap analysis |
| `PROTECTION_AUDIT.json` | ✅ PASS | 71 files, 0 mismatches |
| `_snapshot_before.json` | ✅ Có | SHA256 baseline snapshot |
| `V6_PHASE2_1_RELIABILITY_REPORT.md` | ✅ File này | Final audit report |

---

## A. Target Leakage Audit

**Verdict: ✅ PASS — Không có blocking leakage**

### Features được kiểm tra
- `te_type_district` — target-encoded loại BĐS × quận
- `te_type_dist_ward` — target-encoded loại BĐS × quận × phường
- `oof_ppm_dist` — OOF price-per-meter² theo quận
- `oof_ppm_ward` — OOF price-per-meter² theo phường
- `prior_price_dist` — prior price theo quận
- `prior_price_ward` — prior price theo phường

### Kết quả kiểm tra lifecycle

| Bước | Trạng thái | Bằng chứng |
|---|---|---|
| 1. Outer train/test split | ✅ PASS | `GroupShuffleSplit` + explicit overlap check → raises `RuntimeError` nếu có overlap. 4/4 segments: overlap=0 |
| 2. Inner grouped CV | ✅ PASS | `GroupKFold(n_splits=3)` trên `dev_raw`; explicit overlap check tại line 277 |
| 3. Training fold OOF | ✅ PASS | `V6FeatureBuilder.fit_transform_oof()`: 5-fold GroupKFold nội bộ chỉ trên `train_raw`; mỗi fold fit `_fit_map` trên `train_idx`, map `valid_idx` |
| 4. Validation fold invariance | ✅ PASS | `builder.transform(valid_raw)` dùng `self.stat_map` chỉ từ `train_raw`. **Canary test**: mutate `valid_raw["price_vnd"]` → 999,999,999 → kết quả transform giống hệt → target-derived features KHÔNG đọc target từ valid set |
| 5. Final candidate fitting | ✅ PASS | `final_builder.fit_transform_oof(dev_raw, y_dev, dev_groups_full)` chỉ trên `dev_raw`; `transform(test_raw)` dùng `stat_map` từ `dev_raw` |
| 6. Serialization & inference | ✅ PASS | Candidate `.pkl` lưu `builder_state = final_builder.state_dict()`. Load + `transform()` không cần `price_vnd` → round-trip exact |

### Quan sát không blocking (Technical Debt)
> ⚠️ **Non-blocking:** `ml/features/v6_builder.py`, function `V6FeatureBuilder.fit_full()`, lines 252-253: sử dụng `raw frame["ward"]` thay vì `deterministic["ward_verified"]` (khác với `fit_transform_oof` line 218 và `transform` line 282). **Phase 2 không gọi `fit_full()`**, nên Phase 2 không bị ảnh hưởng. Cần fix trước khi training final model (Phase 3).

---

## B. Duplicate & Group Independence Audit

**Verdict: ✅ PASS — Contamination < 5% threshold**

### Verified duplicates (exact listing_id / URL)
| Loại | Số lượng |
|---|---|
| Exact listing_id groups | 0 |
| Exact source_url groups | 0 |
| Crosses dev/test | 0 |

**Lý do:** `build_group_keys()` group theo `listing_id / source_url` → verified duplicates không bao giờ bị tách đôi sang dev/test.

### Highly probable duplicates (title_sim ≥ 0.85, area_diff ≤ 0.5, price_diff ≤ 2%)
| Phân khúc | Tổng cặp | Cross dev/test | Test rows bị ảnh hưởng | Test size | Contamination |
|---|---:|---:|---:|---:|---:|
| Phòng trọ | 10 | 2 | 2 | 253 | **0.79%** ✅ |
| Căn hộ mini | 1 | 0 | 0 | 107 | **0.00%** ✅ |
| Căn hộ chung cư | 9 | 4 | 4 | 124 | **3.23%** ✅ |
| Nhà nguyên căn | 17 | 7 | 6 | 163 | **3.68%** ✅ |
| **Tổng** | **37** | **13** | **12** | **647** | **max 3.68%** |

**Nguồn gốc:** Phần lớn là repost từ bds123.vn/phongtro123.com cùng quận, khác phường. Không có cross-source cross-dev/test pairs ảnh hưởng lớn.

---

## C. Multi-seed Stability Validation

**Cấu hình:** 5 seeds × 3 inner folds = **15 evaluations per segment/algorithm**  
**Seeds:** `[42, 2025, 2026, 7777, 20261126]`  
**Algorithms evaluated:** CatBoost, LightGBM, RandomForest, Ridge  
**⚠️ XGBoost:** Không available trong Python 3.14.10 — `skipped, not fabricated`

### Bảng ranking tổng hợp (15-fold mean MAE)

#### Phòng trọ
| Rank | Algorithm | MAE mean | MAE std | CV% | R² mean | WAPE mean |
|---|---|---:|---:|---:|---:|---:|
| 🥇 1 | **CatBoost** | 704,859 | 22,201 | **3.15%** | 0.4468 | 20.77% |
| 2 | Ridge | 714,059 | 32,605 | 4.57% | 0.2913 | 21.05% |
| 3 | LightGBM | 720,869 | 30,239 | 4.19% | 0.4159 | 21.24% |
| 4 | RandomForest | 723,274 | 28,104 | 3.89% | 0.4167 | 21.31% |

**Gap top1 vs top2:** 1.31% (marginal)  
**Seed winners:** CatBoost(42), Ridge(2025), LightGBM(2026), CatBoost(7777), CatBoost(20261126)

#### Căn hộ mini
| Rank | Algorithm | MAE mean | MAE std | CV% | R² mean | WAPE mean |
|---|---|---:|---:|---:|---:|---:|
| 🥇 1 | **Ridge** | 903,111 | 61,066 | 6.76% | 0.4522 | 18.21% |
| 2 | CatBoost | 909,784 | 74,648 | 8.21% | 0.4379 | 18.34% |
| 3 | RandomForest | 921,527 | 72,557 | 7.87% | 0.4345 | 18.58% |
| 4 | LightGBM | 931,968 | 75,257 | 8.08% | 0.4191 | 18.79% |

**Gap top1 vs top2:** 0.74% (rất nhỏ, NO CLEAR WINNER)  
**Seed winners:** CatBoost(42), Ridge(2025, 2026, 7777), CatBoost(20261126)

#### Căn hộ chung cư
| Rank | Algorithm | MAE mean | MAE std | CV% | R² mean | WAPE mean |
|---|---|---:|---:|---:|---:|---:|
| 🥇 1 | **Ridge** | 2,083,735 | 194,672 | 9.34% | 0.5520 | 23.52% |
| 2 | CatBoost | 2,172,417 | 191,343 | 8.81% | 0.5096 | 24.51% |
| 3 | LightGBM | 2,216,196 | 195,153 | 8.81% | 0.4942 | 25.02% |
| 4 | RandomForest | 2,263,084 | 181,224 | 8.01% | 0.4747 | 25.55% |

**Gap top1 vs top2:** 4.26% (rõ ràng)  
**Seed winners:** Ridge × 5/5 seeds

#### Nhà nguyên căn
| Rank | Algorithm | MAE mean | MAE std | CV% | R² mean | WAPE mean |
|---|---|---:|---:|---:|---:|---:|
| 🥇 1 | **CatBoost** | 4,487,970 | 360,068 | **8.02%** | 0.2150 | 42.11% |
| 2 | RandomForest | 4,622,617 | 353,134 | 7.64% | 0.1782 | 43.38% |
| 3 | LightGBM | 4,668,125 | 279,493 | 5.99% | 0.2109 | 43.84% |
| 4 | ⛔ **Ridge** | **9,840,822 (CATASTROPHIC)** | 17,014,633 | **172.9%** | -628.72 | 93.40% |

**Gap top1 vs top2:** 3.00% (rõ ràng)  
**Seed winners:** CatBoost × 5/5 seeds  
**⛔ CRITICAL FINDING:** Ridge trong House segment có `mae_vnd_std = 17,014,632` (CV=172.9%), RMSE std=231M, R² mean = -628 → **Numerical instability nghiêm trọng** do log-space overflow/regularization collapse trong một số seeds. Ridge **KHÔNG phù hợp cho Nhà nguyên căn.**

---

## D. Underprediction & Residual Analysis

### Tóm tắt bias theo phân khúc (Best algorithm — Residual Analysis trên dev OOF)

| Phân khúc | Algorithm | n | Mean bias (VND) | Underpred rate | Nhận xét |
|---|---|---:|---:|---:|---|
| Phòng trọ | CatBoost | 1,009 | -127,691 | 51.93% | Bias nhỏ, cân bằng |
| Căn hộ mini | Ridge | 425 | -123,542 | 51.29% | Bias nhỏ, cân bằng |
| Căn hộ chung cư | Ridge | 495 | -507,346 | 47.68% | Moderate bias |
| Nhà nguyên căn | CatBoost | 651 | -2,069,223 | 51.46% | Bias đáng kể (~2.07M VND) |

### Log-retransformation Jensen's Inequality (Duan smearing factor)

| Phân khúc / Algorithm | Smearing factor | Implied Jensen underpred |
|---|---:|---:|
| Phòng trọ / CatBoost | 1.0376 | 3.62% |
| Căn hộ mini / Ridge | 1.0271 | 2.64% |
| Căn hộ chung cư / Ridge | 1.0525 | 4.99% |
| Căn hộ chung cư / CatBoost | 1.0595 | 5.62% |
| Nhà nguyên căn / CatBoost | **1.2023** | **16.83%** |

**Giải thích:** Mô hình train trên `log1p(price)`, dự đoán `ŷ = log1p(pred)`, sau đó `expm1(ŷ)`. Theo bất đẳng thức Jensen, `E[expm1(ŷ)]` ≤ `expm1(E[ŷ])` → model có xu hướng underpredict giá thực tế một cách có hệ thống. Smearing factor > 1.0 xác nhận bias này.

### High-price tail analysis (Căn hộ chung cư / CatBoost)

| Phạm vi giá | n | MAE | Mean bias | Underpred % |
|---|---:|---:|---:|---:|
| ≤ 3M VND | 17 | 1,385,962 | +1,385,962 | 0.0% |
| 3–5M VND | 84 | 1,240,188 | +1,111,349 | 15.5% |
| 5–8M VND | 188 | 1,360,531 | +653,858 | 37.2% |
| 8–12M VND | 121 | 1,671,949 | -582,732 | 59.5% |
| 12–20M VND | 67 | 4,144,785 | -3,318,315 | 86.6% |
| > 20M VND | 18 | 13,110,037 | -13,110,037 | **100.0%** |
| **Top 10% (≥15M)** | **55** | **7,583,504** | **-7,491,808** | **96.4%** ⛔ |

> **⛔ HIGH-PRICE TAIL UNDERPREDICTION NGHIÊM TRỌNG:** Với Căn hộ chung cư, 96.4% tin đăng giá ≥ 15M VND bị underpredict, mean bias = -7.5M VND. Phải xử lý trong Phase 2.2.

### Nguyên nhân House underprediction
1. **Sparse high-price tail:** Nhà nguyên căn > 30M VND chiếm <5% nhưng kéo lệch distribution
2. **Jensen's inequality (log1p):** Hệ thống trong mọi segment có target log-transform
3. **Missing features:** Không có floor plan, renovation status, street frontage (hẻm vs mặt tiền), số tầng → model thiếu thông tin định giá premium
4. **Limited neighborhood-level signals:** OOF PPM theo phường chỉ ổn định ở ward có ≥ 10 samples

---

## E. Baseline Comparison

**Verdict: ✅ ML rõ ràng vượt baseline ở tất cả 4 phân khúc**

| Phân khúc | Best ML | Best ML MAE | Best Baseline | Best Baseline MAE | ML advantage |
|---|---|---:|---|---:|---:|
| Phòng trọ | CatBoost | **704,859** | AreaBucketMedian | 883,562 | **-20.2%** ✅ |
| Căn hộ mini | Ridge | **903,111** | AreaBucketMedian | 1,084,161 | **-16.7%** ✅ |
| Căn hộ chung cư | Ridge | **2,083,735** | AreaBucketMedian | 3,161,191 | **-34.1%** ✅ |
| Nhà nguyên căn | CatBoost | **4,487,970** | DistrictMedian | 5,518,690 | **-18.7%** ✅ |

Baseline đã thử:
- `GlobalSegmentMedian`: median toàn segment
- `DistrictMedian`: median theo quận
- `PropertyTypeDistrictMedian`: median theo loại BĐS × quận
- `PropertyTypeDistrictAreaBucketMedian`: median theo loại BĐS × quận × diện tích bucket

---

## F. Model Selection Reassessment

### Phòng trọ

| Phase 2 verdict | Phase 2.1 verdict | Thay đổi |
|---|---|---|
| CatBoost (research candidate) | **CatBoost — UPHELD** | Không thay đổi |

**Lý do:** CatBoost wins 3/5 seeds (tổng MAE), stable nhất (CV=3.15%), R²=0.447 cao nhất. Gap 1.31% marginal nhưng CatBoost nhất quán hơn Ridge về R² (0.447 vs 0.291).

### Căn hộ mini

| Phase 2 verdict | Phase 2.1 verdict | Thay đổi |
|---|---|---|
| No Clear Winner | **No Clear Winner — UPHELD** (nhưng Ridge nhỉnh hơn) | Không thay đổi |

**Lý do:** Ridge wins 3/5 seeds, gap chỉ 0.74% → thực sự không có winner rõ ràng. Multi-seed cung cấp thêm bằng chứng Ridge nhỉnh hơn, nhưng chưa đủ decisive. Phase 2.2 cần đánh giá với XGBoost và hyperparameter tuning.

### Căn hộ chung cư

| Phase 2 verdict | Phase 2.1 verdict | Thay đổi |
|---|---|---|
| Ridge (research candidate) | **Ridge — CONFIRMED** | Không thay đổi |

**Lý do:** Ridge wins 5/5 seeds, gap 4.26%, consistent. Tuy nhiên **phải xử lý high-price tail underprediction** (96.4% underpred ≥ 15M VND) trước khi promote.

### Nhà nguyên căn

| Phase 2 verdict | Phase 2.1 verdict | Thay đổi |
|---|---|---|
| No Clear Winner | **CatBoost — TENTATIVE (cần bias investigation)** | ⚠️ **THAY ĐỔI** |

**Lý do:** CatBoost wins 5/5 seeds với gap 3.00% → không còn "No Clear Winner". Tuy nhiên:
- Mean bias = -2.0M VND (underprediction đáng kể)
- CV = 8.02% (moderate instability)
- Ridge bị loại vì numerical instability nghiêm trọng (CV=172.9%)
- **Khuyến nghị:** Cần điều tra bias correction và test với XGBoost trước khi confirm là candidate Phase 3

---

## Vấn đề còn tồn tại (Open Issues)

### 🔴 Blocking cho Phase 3 (cần giải quyết trước promotion)
| # | Vấn đề | Mức độ | File/Function |
|---|---|---|---|
| 1 | High-price tail underprediction — Apartment ≥ 15M (96.4% underpred) | Blocking Phase 3 | `v6_builder.py` target transform |
| 2 | `fit_full()` ward discrepancy vs `fit_transform_oof()` | Blocking Phase 3 | `v6_builder.py` lines 252-253 |

### 🟡 Non-blocking cho Phase 2.2 (cần theo dõi)
| # | Vấn đề | Mức độ | Ghi chú |
|---|---|---|---|
| 3 | XGBoost chưa được đánh giá trong multi-seed stability | Partial | Phase 2 dùng Python 3.11.9; audit dùng Python 3.14.10 không có XGBoost |
| 4 | Jensen's inequality bias (log1p retransformation) | Phase 2.2 | Duan smearing factor 1.0595 → 5.62% implied underpred |
| 5 | House CV=8.02% — moderate instability | Phase 2.2 | CatBoost tentative, cần hyperparameter tuning |
| 6 | Ridge CATASTROPHIC instability trong House | Closed | Ridge bị loại khỏi House candidate list |
| 7 | `has_fingerprint` feature toàn NaN trong House | Monitor | SimpleImputer skip → không blocking, nhưng feature useless |

---

## Protection Audit (Final)

| Metric | Giá trị |
|---|---|
| Protected files count | 71 |
| Mismatches detected | **0** |
| Status | ✅ **PASS** |

**Snapshot baseline:** `_snapshot_before.json`  
**Files bảo vệ bao gồm:**
- `data/processed/clean_dataset_v6_trusted.csv`
- `models/candidates/v6_phase2/run_20261127_03/` (toàn bộ artifacts)
- `ml/features/v6_builder.py`, `v6_group_oof.py`, `v6_contract.py`
- `ml/evaluation/benchmark_v6_phase2_fair.py`
- Và 66 files khác

**Không có file production nào (V5.5, V5.4, API) bị thay đổi.**

---

## Khuyến nghị Phase 2.2

Nếu được phê duyệt tiếp tục, Phase 2.2 nên:

1. **Tái chạy multi-seed với Python 3.11.9** để đánh giá XGBoost trong cùng điều kiện
2. **Hyperparameter tuning** cho CatBoost (Room, House) và Ridge (Apartment) — hiện tại Phase 2 dùng default params
3. **Bias correction research:**
   - Duan smearing correction cho log1p retransformation
   - Quantile-blended ensemble cho high-price tail (Apartment ≥ 15M)
   - House underprediction investigation (feature engineering cho premium signals)
4. **Fix `fit_full()` ward discrepancy** trước khi training final model
5. **Mini Apartment tie-breaking:** Thêm XGBoost + tuning để phân định Ridge vs CatBoost

---

## Tóm tắt quyết định cuối

```
┌─────────────────────────────────────────────────────────────────┐
│  FINAL DECISION: RELIABLE ENOUGH FOR PHASE 2.2                  │
├─────────────────────────────────────────────────────────────────┤
│  Phòng trọ      → CatBoost confirmed (Phase 2 upheld)           │
│  Căn hộ mini    → No Clear Winner upheld (Ridge slightly ahead) │
│  Căn hộ chung cư → Ridge confirmed (high-price bias to fix)     │
│  Nhà nguyên căn  → CatBoost tentative (needs bias investigation)│
├─────────────────────────────────────────────────────────────────┤
│  Production: V5.5 vẫn là production — KHÔNG thay đổi           │
│  Fallback: V5.4 vẫn là fallback — KHÔNG thay đổi               │
│  V6: Research-only — CHƯA promote                               │
└─────────────────────────────────────────────────────────────────┘
```

**Chờ phê duyệt của người dùng trước khi tiến hành Phase 2.2.**

---

*Report generated by automated audit pipeline. All numerical values sourced directly from:*  
- `LEAKAGE_AUDIT.json` — `status: PASS`  
- `DUPLICATE_AUDIT.json` — `status: PASS`  
- `MODEL_STABILITY.json` — seed winner tables, CV% values  
- `MULTI_SEED_SUMMARY.csv` — MAE means and stds  
- `BASELINE_COMPARISON.csv` — baseline MAE values  
- `UNDERPREDICTION_ANALYSIS.json` — bias, smearing factor, tail analysis  
- `PROTECTION_AUDIT.json` — `status: PASS`, 71 files, 0 mismatches  
