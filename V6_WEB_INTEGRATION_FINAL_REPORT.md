# Smart PropTech V6 — Web Production Integration Final Report

**Ngày hoàn thành:** 2026-11-27  
**Kiến trúc tích hợp:** React + Vite (`5173`) → Node.js + Express (`3000`) → FastAPI V6 Unified Runtime (`8001`)  
**Trạng thái Production:** **V6 Active** cho `Phòng trọ` và `Căn hộ chung cư`; `NOT_READY` (chặn có kiểm soát, không trả giá giả) cho `Căn hộ mini` và `Nhà nguyên căn`. V5.5 và V5.4 được giữ nguyên vẹn để rollback tức thì.

---

## 1. Mô hình cuối cùng theo từng phân khúc (Final Model per Segment)

Gói artifact V6 đóng gói tại `ai_service/models/v6_production/` (`v6_manifest.json`, contract `v6_foundation_3`, builder `v6_builder_v3_1`):

| Phân khúc | Trạng thái | Thuật toán & Config | Retransformation | CV MAE (Phase 2.2) | Ghi chú |
|---|---|---|---|---:|---|
| **Phòng trọ** (`room`) | ✅ `READY` | CatBoost (`cb_d5_lr05_i300_l2_12`) | `segment_smearing` (`×1.0376`) | 703,917 VNĐ | Có giải thích SHAP XAI |
| **Căn hộ chung cư** (`apartment`) | ✅ `READY_WITH_TAIL_LIMITATION` | Ridge (`alpha=10.0`) | `conditional_smearing` | 2,114,722 VNĐ | Hiển thị cảnh báo nếu giá dự đoán ≥ 15–20M VNĐ |
| **Căn hộ mini** (`mini_apartment_g1`) | ⛔ `NOT_READY` | — | — | — | Chưa có winner rõ ràng (Ridge vs CatBoost chênh 0.74%) |
| **Nhà nguyên căn** (`house`) | ⛔ `NOT_READY` | — | — | — | Độ chính xác chưa đạt ngưỡng (`R²=0.215`, thiếu đặc trưng mặt tiền/tầng) |

---

## 2. AI Service API Endpoints (`ai_service/api/price_api.py`, Port `8001`)

- **Runtime mới:** `ai_service/ml/inference/v6_runtime.py` (`V6InferenceRuntime`, `SegmentNotReadyError`)
- **Endpoints:**
  - `GET /health` & `GET /api/health` — Trạng thái service, `model_version: "v6"`, `enabled_segments`, `not_ready_segments`.
  - `GET /model-status` & `GET /api/model-status` — Chi tiết từng phân khúc (`READY`, `READY_WITH_TAIL_LIMITATION`, `NOT_READY`), thuật toán, config, trạng thái load.
  - `POST /predict-price` & `POST /api/predict-price` — Định tuyến theo phân khúc V6:
    - Phân khúc `READY` / `READY_WITH_TAIL_LIMITATION`: Áp dụng đúng `V6FeatureBuilderV31` (giữ `NaN` cho biến số thiếu, kiểm duyệt `ward_verified`), trả `200 OK` kèm `predicted_price_vnd`, `price_range`, `input_quality`, `model_info`, `explanation` (SHAP cho CatBoost).
    - Phân khúc `NOT_READY`: Trả `503` với `error_code: "SEGMENT_NOT_READY"`, `readiness: "NOT_READY"`, không fallback sang phân khúc khác hay V5.5/V5.4.
    - Input sai (`district` ngoài danh sách, `room_type` lạ, `area_m2 <= 5`): Trả `422`.

---

## 3. Tích hợp Node.js Backend (`server/`, Port `3000`)

- **Files đã cập nhật:**
  - `server/src/controllers/aiController.js`
  - `server/src/routes/aiRoutes.js`
- **Các thay đổi chính:**
  - `POST /api/ai/predict-price` (giữ nguyên middleware `protect` JWT):
    - Kiểm tra `district`, `room_type`, `area_m2` (trả `422 VALIDATION_ERROR` nếu thiếu/sai).
    - Forward request tới `PRICE_API_URL/predict-price` (`http://localhost:8001/predict-price`, timeout `30000ms`).
    - Forward nguyên trạng thái `503 SEGMENT_NOT_READY` cho phân khúc chưa sẵn sàng.
    - Xử lý rõ lỗi timeout (`504 AI_SERVICE_TIMEOUT`) và service offline (`503 AI_SERVICE_UNAVAILABLE`) — **loại bỏ hoàn toàn fallback giả lập (`market_estimation`)** để không hiển thị giá sai lệch.
  - Thêm `GET /api/ai/price-model-status` (có `protect`) proxy tới `GET /model-status`.

---

## 4. Tích hợp React Frontend (`client/`, Port `5173`)

- **Files đã cập nhật:**
  - `client/src/services/aiService.js`: Thêm `getPriceModelStatus()`, cập nhật `predictPrice()`.
  - `client/src/components/ai/AiPriceSuggestionWidget.jsx` (dùng trong `EditListing.jsx` và `BuildingDetail.jsx`):
    - Giữ nguyên giao diện và bố cục hiện có.
    - Hiển thị badge phiên bản/thuật toán động từ `result.model_info` (ví dụ `V6 · CatBoost`, `V6 · Ridge`) và `result.disclaimer`.
    - Hiển thị cảnh báo `result.model_info.limitations` (ví dụ cảnh báo phân khúc chung cư cao cấp `>20 triệu/tháng`).
    - Xử lý riêng `error_code === 'SEGMENT_NOT_READY'`: hiển thị hộp thông báo màu hổ phách *"Gợi ý giá AI tạm thời chưa khả dụng cho phân khúc ... (đang được kiểm định)"*, **không hiển thị giá giả** và vẫn cho phép người dùng tự nhập giá và lưu tin đăng bình thường.

---

## 5. Ví dụ Request / Response hoàn chỉnh

### Request (`POST /api/ai/predict-price`)
```json
{
  "district": "Cầu Giấy",
  "ward": "Dịch Vọng Hậu",
  "area_m2": 25.0,
  "room_type": "Phòng trọ",
  "furniture_level": "Nội thất đầy đủ",
  "has_ac": 1,
  "has_water_heater": 1,
  "has_parking": 1,
  "has_wifi": 1,
  "floor": 3
}
```

### Response thực tế (`200 OK`)
```json
{
  "success": true,
  "predicted_price_vnd": 3700000,
  "price_display": "3,700,000 VNĐ/tháng",
  "price_range": {
    "low": 3350000,
    "high": 4050000,
    "min_price": 3350000,
    "max_price": 4050000,
    "method": "fixed_10_percent_heuristic_not_calibrated",
    "calibrated": false
  },
  "model_info": {
    "model_type": "v6_room_catboost",
    "model_name": "Smart PropTech V6 (CatBoost - cb_d5_lr05_i300_l2_12)",
    "model_version": "v6",
    "readiness": "READY",
    "algorithm": "CatBoost",
    "retransformation_mode": "segment_smearing",
    "smearing_factor_applied": 1.0376
  }
}
```

### Response phân khúc `NOT_READY` (`503 Service Unavailable`)
```json
{
  "success": false,
  "available": false,
  "error_code": "SEGMENT_NOT_READY",
  "readiness": "NOT_READY",
  "segment": "Căn hộ mini",
  "message": "Phân khúc Căn hộ mini đang trong quá trình kiểm định (chưa có mô hình vượt trội rõ ràng giữa Ridge và CatBoost ở Phase 2.2)."
}
```

---

## 6. Kết quả kiểm thử End-to-End

| Hạng mục kiểm thử | Kết quả | Chi tiết quan sát thực tế |
|---|---|---|
| **AI API `/health` & `/model-status` (`8001`)** | ✅ PASS | `200 OK`, `version: v6`, `enabled: ['Phòng trọ', 'Căn hộ chung cư']`, `not_ready: ['Căn hộ mini', 'Nhà nguyên căn']` |
| **AI API `Phòng trọ` (`8001`)** | ✅ PASS | Đầy đủ thông số: `3,600,000 VNĐ`; thiếu biến tùy chọn: `3,100,000 VNĐ` (`nan_preserved=18`) |
| **AI API `Căn hộ chung cư` (`8001`)** | ✅ PASS | `75m²` Nam Từ Liêm: `13,700,000 VNĐ`; `140m²` Tây Hồ: `30,150,000 VNĐ` kèm `limitations` warning |
| **AI API `NOT_READY` (`8001`)** | ✅ PASS | `Căn hộ mini` & `Nhà nguyên căn` đều trả `503 SEGMENT_NOT_READY` |
| **AI API Invalid Input (`8001`)** | ✅ PASS | Quận sai, `room_type` sai, `area_m2 <= 5` đều trả `422` |
| **Backend Express → AI API (`3000 → 8001`)** | ✅ PASS | Không token → `401`; có JWT: `Room` → `3,700,000` (`200`), `Apartment` → `11,950,000` (`200`), `Mini`/`House` → `503 SEGMENT_NOT_READY`, `area=2` → `422` |
| **Backend AI Offline Handling** | ✅ PASS | Khi port AI không kết nối được → trả `503 AI_SERVICE_UNAVAILABLE`, không trả giá giả |
| **Frontend Vite Build (`client/`)** | ✅ PASS | `npm run build` thành công (`0` lỗi, `1927` modules) |
| **Browser UI (`5173`)** | ⚠️ PARTIAL | Vite serve trang `/login` bình thường; chưa đăng nhập được qua UI do MySQL chưa bật trên máy (`POST /api/auth/login` trả `500 ECONNREFUSED`) |
| **Rollback V5.5 & V5.4** | ✅ PASS | Đã test load trực tiếp `PRICE_API_MODEL_TIER=v5_5_production` (`catboost_v5_5_split`) và `v5_4_fallback` (`catboost_v5_4_split`) thành công |

---

## 7. Hướng dẫn khởi động cả 3 service

1. **AI Service (Port 8001):**
   ```powershell
   cd D:\DA\ProTech_ProjectPTIT-hieu\ai_service
   D:\DevTools\Python\python.exe api/price_api.py
   ```
2. **Node.js Backend (Port 3000):** *(yêu cầu MySQL đang chạy để dùng tính năng đăng nhập/lưu DB)*
   ```powershell
   cd D:\DA\ProTech_ProjectPTIT-hieu\server
   npm run dev
   ```
3. **React Frontend (Port 5173):**
   ```powershell
   cd D:\DA\ProTech_ProjectPTIT-hieu\client
   npm run dev
   ```

---

## 8. Hướng dẫn Rollback về V5.5 / V5.4

Toàn bộ model `models/production/` (V5.5), `models/fallback/` (V5.4) và bản backup code `ai_service/api/price_api.v5_5_backup.py` được giữ nguyên vẹn. Để rollback tức thì mà không cần sửa code:

- **Rollback về V5.5:**
  ```powershell
  $env:PRICE_API_MODEL_TIER = "v5_5_production"
  D:\DevTools\Python\python.exe api/price_api.py
  ```
- **Rollback về V5.4 Fallback:**
  ```powershell
  $env:PRICE_API_FORCE_FALLBACK = "1"
  D:\DevTools\Python\python.exe api/price_api.py
  ```
- Hoặc khôi phục file cấu hình gốc từ `ai_service/api/price_api.v5_5_backup.py`.
