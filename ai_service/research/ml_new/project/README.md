# Smart PropTech ML-new

## Trạng thái

Bốn dataset độc lập được xây từ `extracted_v6` và bốn mô hình CatBoost offline đã được huấn luyện. Các model chưa được tích hợp hoặc deploy vào production.

## Dataset

- `datasets/room_dataset.csv`: 3,895 dòng
- `datasets/mini_apartment_dataset.csv`: 1,094 dòng
- `datasets/house_dataset.csv`: 349 dòng
- `datasets/apartment_dataset.csv`: 211 dòng
- `datasets/quarantine.csv`: 1,104 dòng

Target là `monthly_total_rent_vnd` — tổng tiền thuê của toàn bộ bất động sản mỗi tháng. Dataset model chỉ chứa target, feature đã cấu hình và identity columns; dữ liệu lỗi giữ trong `quarantine.csv`.

## Train và đánh giá

Chạy lại bằng Python environment có CatBoost, pandas, numpy và scikit-learn:

```powershell
& 'D:\DevTools\Python\python.exe' 'build_clean_datasets.py'
& 'D:\DevTools\Python\python.exe' 'train_catboost.py'
```

`train_catboost.py` dùng seed cố định `20261212`, chia khoảng 70/15/15 cho train/validation/test, chọn cấu hình chỉ trên validation, sau đó refit trên train + validation và đánh giá test đúng một lần.

Các candidate gồm raw-target và log-target, với các biến thể depth, learning rate, iterations, regularization, random strength và bagging temperature. Kết quả nằm trong `reports/catboost_results.json`.

Kiểm tra độ ổn định trên ba seed phát triển (không đọc test set) nằm trong `reports/catboost_stability.json`:

| Segment | Mean validation MAE | Std MAE | Mean WAPE | Mean R² | Đánh giá |
|---|---:|---:|---:|---:|---|
| room | 647,281 VND | 32,510 | 19.43% | 0.379 | tương đối ổn định |
| mini_apartment | 638,179 VND | 46,475 | 14.10% | 0.592 | khá tốt, dao động vừa |
| house | 4,551,979 VND | 906,762 | 37.64% | 0.249 | không ổn định, chưa đủ tin cậy cao |
| apartment | 2,257,185 VND | 372,421 | 24.78% | 0.428 | mẫu nhỏ, dao động đáng kể |

## Kết quả test

| Segment | Model được chọn | MAE (VND) | RMSE (VND) | WAPE | R² |
|---|---|---:|---:|---:|---:|
| room | `baseline_log` | 613,222 | 868,338 | 18.48% | 0.464 |
| mini_apartment | `baseline_raw` | 585,943 | 859,338 | 13.22% | 0.596 |
| house | `baseline_log` | 3,532,857 | 5,665,366 | 32.17% | 0.307 |
| apartment | `baseline_log` | 1,955,288 | 2,814,743 | 22.01% | 0.554 |


## Model artifacts

- `models/room/model.cbm`
- `models/mini_apartment/model.cbm`
- `models/house/model.cbm`
- `models/apartment/model.cbm`

Mỗi segment có `metadata.json` chứa feature order, categorical features, seed, split, cấu hình đã chọn và validation candidates.

## Scripts

- `build_clean_datasets.py`: tạo lại dataset và quarantine từ extracted_v6.
- `train_catboost.py`: train, chọn cấu hình trên validation, refit và đánh giá test.
- `evaluate_catboost_stability.py`: đánh giá độ dao động trên ba seed mà không dùng test.
- `predict_catboost.py`: nạp model và dự đoán offline một bản ghi.
- `reports/catboost_results.json`: metrics test và candidate validation.
- `reports/catboost_stability.json`: mean/std metrics qua ba seed.

## Dự đoán offline một bản ghi

`predict_catboost.py` yêu cầu đầy đủ các feature model trong JSON; không gọi API và không sửa production:

```powershell
& 'D:\DevTools\Python\python.exe' 'predict_catboost.py' mini_apartment '{"district_observed":"Cầu Giấy","ward_observed":"Dịch Vọng","area_m2":25,"bedrooms_extracted":null,"bathrooms_extracted":null,"floor_extracted":null,"total_floors_extracted":null,"unit_layout_type_research":"studio","has_ac":1,"has_water_heater":1,"has_parking":1,"has_wifi":0,"has_elevator":1,"has_balcony":1,"has_private_bathroom":1,"has_fingerprint":1,"has_loft":0,"has_washing_machine":1,"has_fridge":1,"has_private_kitchen":1,"has_pccc":1,"has_security":1,"has_wardrobe":1,"has_induction_stove":1,"has_hood":1}'
```

## Trước khi tích hợp API

1. Xác nhận business acceptance cho target và rule exact price.
2. Bổ sung kiểm định theo nhiều seed/cross-validation, nhất là house và apartment.
3. Thêm prediction interval hoặc tín hiệu confidence; MAE/R² đơn lẻ chưa thể hiện đầy đủ độ bất định.
4. Kiểm tra input contract và mapping dữ liệu API với đúng feature order trong metadata.
5. Chỉ tích hợp sau khi được phê duyệt; hiện tại các model chỉ là offline artifacts.
