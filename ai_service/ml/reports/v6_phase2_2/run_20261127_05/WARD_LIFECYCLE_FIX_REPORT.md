# WARD LIFECYCLE FIX REPORT (`V6FeatureBuilderV31`)

**Run ID:** `run_20261127_05`  
**Ngày:** 2026-11-27  
**Contract:** `v6_foundation_3` (unchanged)

---

## 1. Nguyên nhân gốc rễ (Root Cause)

Trong `ml/features/v6_builder.py` (Foundation v3):
- `fit_transform_oof()` (dòng 218):
  ```python
  target_frame["ward"] = deterministic.get("ward_verified", pd.Series("unknown", index=frame.index))
  ```
- `transform()` (dòng 282):
  ```python
  target_frame["ward"] = deterministic.get("ward_verified", pd.Series("unknown", index=frame.index))
  ```
- `fit_full()` (dòng 253):
  ```python
  target_frame["ward"] = frame["ward"] if "ward" in frame else "unknown"
  ```

**Hệ quả:** Khi gọi `fit_full()` để fit candidate cuối cùng cho inference, `target_frame["ward"]` sử dụng giá trị `ward` thô chưa qua kiểm duyệt (`ward_source == "structured"`, `ward_confidence >= 1.0`, `is_ward_missing == 0`). Điều này làm:
1. Các ward có `ward_source="text_evidence"`, `ward_confidence < 1.0`, hoặc `is_ward_missing=1` vẫn đi vào lookup của `te_type_dist_ward`, `oof_ppm_ward`, `prior_price_ward` thay vì được gộp vào `"unknown"`.
2. Tạo ra sự lệch pha giữa `fit_full()` và `transform()` (khi `transform()` dùng `ward_verified`, các tin có ward không đạt chuẩn sẽ bị map sang `"unknown"`, không khớp với key đã fit trong `fit_full()`).

---

## 2. Điều kiện Ward Acceptance trong Foundation v3

Xác minh từ `V6FeatureBuilder._ward_verified()` (`ml/features/v6_builder.py`, dòng 80–95):
Một giá trị `ward` chỉ được chấp nhận khi thỏa mãn đồng thời:
1. `ward` không null và không thuộc `{"", "nan", "none", "null", "unknown"}`
2. `ward_source == "structured"`
3. `ward_confidence >= 1.0`
4. `is_ward_missing == 0`

Nếu không thỏa mãn → `ward_verified = "unknown"`.

---

## 3. Giải pháp (Versioned Fix — Không sửa Foundation v3)

Để tuân thủ nguyên tắc không âm thầm sửa đổi `ml/features/v6_builder.py` (Foundation v3):
- Tạo module mới: `ml/features/v6_builder_v3_1.py` định nghĩa class `V6FeatureBuilderV31(V6FeatureBuilder)` với `lifecycle_version = "v6_builder_v3_1"`.
- Override `fit_full()` để dùng:
  ```python
  target_frame["ward"] = deterministic.get("ward_verified", pd.Series("unknown", index=frame.index))
  ```
- Giữ nguyên toàn bộ `v6_foundation_3` contract, feature schema, fingerprint và `state_dict()`/`load_state_dict()`.

### Diff logic giữa `V6FeatureBuilder.fit_full` và `V6FeatureBuilderV31.fit_full`
```diff
- target_frame["ward"] = frame["ward"] if "ward" in frame else "unknown"
+ target_frame["ward"] = deterministic.get("ward_verified", pd.Series("unknown", index=frame.index))
```

---

## 4. Kiểm thử tương thích & Regression Tests

File test mới: `tests/test_v6_builder_v3_1.py`
- `test_fit_full_uses_ward_verified_not_raw_ward`: Xác nhận `fit_full()` loại bỏ ward không đạt chuẩn (`text_evidence`, `confidence=0.85`, `is_ward_missing=1`) vào `"unknown"`, và output của `fit_full()` khớp 100% với `transform()`.
- `test_all_three_lifecycles_share_same_ward_keys`: Xác nhận `fit_transform_oof()` và `fit_full()` tạo ra cùng tập lookup keys cho `te_type_dist_ward`.
- `test_fingerprint_and_state_dict_compatible_with_v3`: Xác nhận fingerprint cho cả 4 profiles (`room`, `mini_apartment_g1`, `apartment`, `house`) giống hệt Foundation v3, và `state_dict()` từ `V6FeatureBuilderV31` load lại được bằng `V6FeatureBuilder` với output `transform()` giống hệt.
