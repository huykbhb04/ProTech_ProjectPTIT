import json
import urllib.request

BASE = "http://127.0.0.1:8013"
PAYLOAD = {
    "district": "Cầu Giấy",
    "area_m2": 25,
    "room_type": "Phòng trọ",
    "title": "Phòng có điều hòa",
}


def get(path):
    with urllib.request.urlopen(BASE + path, timeout=30) as response:
        return response.status, json.loads(response.read().decode("utf-8"))


def post(path, body):
    data = json.dumps(body, ensure_ascii=False).encode("utf-8")
    request = urllib.request.Request(BASE + path, data=data, method="POST", headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.status, json.loads(response.read().decode("utf-8"))

health_status, health = get("/health")
predict_status, prediction = post("/predict-price", PAYLOAD)
print(json.dumps({
    "health_http_status": health_status,
    "health_status": health.get("status"),
    "model_type": health.get("model_type"),
    "primary_tier": health.get("primary_tier"),
    "ml_new_candidate_status": health.get("ml_new_candidate_status"),
    "v6_candidate_status": health.get("v6_candidate_status"),
    "prediction_http_status": predict_status,
    "prediction_success": prediction.get("success"),
    "prediction_price": prediction.get("predicted_price_vnd"),
    "prediction_tier": prediction.get("model_info", {}).get("tier"),
}, ensure_ascii=False, indent=2))
if health_status != 200 or predict_status != 200 or not prediction.get("success"):
    raise SystemExit(1)
if health.get("primary_tier") != "v6_unified" or prediction.get("model_info", {}).get("tier") != "v6_unified":
    raise SystemExit("V6 direct mode failed")
