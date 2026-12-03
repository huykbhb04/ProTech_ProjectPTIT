import requests
import time

tests = [
    {
        "name": "Phòng trọ",
        "body": {
            "district": "Cầu Giấy",
            "area_m2": 20,
            "room_type": "Phòng trọ",
            "furniture_level": "Nội thất cơ bản",
            "has_ac": 1,
            "has_water_heater": 1,
            "has_parking": 0,
            "has_wifi": 0,
            "floor": 3,
            "max_occupants": 2
        }
    },
    {
        "name": "Nhà nguyên căn",
        "body": {
            "district": "Đống Đa",
            "area_m2": 60,
            "room_type": "Nhà nguyên căn",
            "furniture_level": "Không nội thất",
            "has_ac": 1,
            "has_water_heater": 1,
            "has_parking": 1,
            "has_wifi": 0,
            "floor": 1,
            "max_occupants": 4
        }
    },
    {
        "name": "Căn hộ chung cư",
        "body": {
            "district": "Nam Từ Liêm",
            "area_m2": 70,
            "room_type": "Căn hộ chung cư",
            "furniture_level": "Nội thất đầy đủ",
            "has_ac": 1,
            "has_water_heater": 1,
            "has_parking": 1,
            "has_wifi": 1,
            "floor": 15,
            "max_occupants": 4
        }
    },
    {
        "name": "Căn hộ mini",
        "body": {
            "district": "Cầu Giấy",
            "area_m2": 30,
            "room_type": "Căn hộ mini",
            "furniture_level": "Nội thất đầy đủ",
            "has_ac": 1,
            "has_water_heater": 1,
            "has_parking": 1,
            "has_wifi": 1,
            "floor": 5,
            "max_occupants": 2
        }
    },
    {
        "name": "Ánh xạ cũ (Chung cư mini)",
        "body": {
            "district": "Cầu Giấy",
            "area_m2": 28,
            "room_type": "Chung cư mini",
            "furniture_level": "Nội thất đầy đủ",
            "has_ac": 1,
            "has_water_heater": 1,
            "has_parking": 1,
            "has_wifi": 1,
            "floor": 4,
            "max_occupants": 2
        }
    },
    {
        "name": "Ánh xạ cũ (Căn hộ dịch vụ)",
        "body": {
            "district": "Tây Hồ",
            "area_m2": 35,
            "room_type": "Căn hộ dịch vụ",
            "furniture_level": "Nội thất đầy đủ",
            "has_ac": 1,
            "has_water_heater": 1,
            "has_parking": 1,
            "has_wifi": 1,
            "floor": 3,
            "max_occupants": 2
        }
    }
]

print("=== BẮT ĐẦU TEST DỰ ĐOÁN GIÁ (PRICE API) ===")
for t in tests:
    t0 = time.perf_counter()
    res = requests.post("http://localhost:8001/predict-price", json=t["body"])
    dt = (time.perf_counter() - t0) * 1000
    if res.status_code == 200:
        data = res.json()
        print(f"[{t['name']}] -> {data['price_display']} (Phản hồi: {dt:.1f}ms)")
        print(f"   Khoảng giá gợi ý: {data['price_range']['low_display']} - {data['price_range']['high_display']}")
    else:
        print(f"[{t['name']}] LỖI {res.status_code}: {res.text}")

print("\n=== TEST TRƯỜNG HỢP NGOẠI LỆ / DỮ LIỆU SAI ===")
# 1. Thiếu district hoặc district lạ
invalid_cases = [
    ("Quận không có trong danh sách", {"district": "Quận 1 Sài Gòn", "area_m2": 20, "room_type": "Phòng trọ", "furniture_level": "Nội thất cơ bản", "has_ac": 0, "has_water_heater": 0, "has_parking": 0, "has_wifi": 0, "floor": 1, "max_occupants": 1}),
    ("Diện tích âm / quá nhỏ", {"district": "Cầu Giấy", "area_m2": 2, "room_type": "Phòng trọ", "furniture_level": "Nội thất cơ bản", "has_ac": 0, "has_water_heater": 0, "has_parking": 0, "has_wifi": 0, "floor": 1, "max_occupants": 1}),
    ("Loại phòng không xác định", {"district": "Cầu Giấy", "area_m2": 25, "room_type": "Biệt thự nghỉ dưỡng", "furniture_level": "Nội thất cơ bản", "has_ac": 0, "has_water_heater": 0, "has_parking": 0, "has_wifi": 0, "floor": 1, "max_occupants": 1}),
]

for label, payload in invalid_cases:
    res = requests.post("http://localhost:8001/predict-price", json=payload)
    print(f"Case [{label}] -> Status: {res.status_code}")
    if res.status_code == 200:
        print(f"   Handled gracefully -> {res.json()['price_display']}")
    else:
        print(f"   Validation rejected as expected: {res.json().get('detail', res.text)[:80]}...")
