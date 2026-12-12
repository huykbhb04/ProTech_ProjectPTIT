"""Load a trained ML-new CatBoost model and predict one listing.

This is an offline validation utility only. It does not call an API or modify
production code. Pass a segment and a JSON object containing the model feature
columns, for example:

python predict_catboost.py mini_apartment '{"district_observed":"Cầu Giấy","ward_observed":"Dịch Vọng","area_m2":25,"has_ac":1}'
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from catboost import CatBoostRegressor

ROOT = Path(__file__).resolve().parent
MODEL_ROOT = ROOT / "models"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("segment", choices=("room", "mini_apartment", "house", "apartment"))
    parser.add_argument("features_json", help="JSON object containing model feature values")
    args = parser.parse_args()

    metadata_path = MODEL_ROOT / args.segment / "metadata.json"
    model_path = MODEL_ROOT / args.segment / "model.cbm"
    if not metadata_path.exists() or not model_path.exists():
        raise FileNotFoundError(f"Missing model artifact for segment: {args.segment}")

    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    values: dict[str, Any] = json.loads(args.features_json)
    columns = metadata["feature_columns"]
    categorical = set(metadata["categorical_features"])

    missing = [column for column in columns if column not in values]
    if missing:
        raise ValueError(f"Missing model features: {missing}")

    frame = pd.DataFrame([{column: values[column] for column in columns}], columns=columns)
    for column in columns:
        if column in categorical:
            frame[column] = frame[column].fillna("__MISSING__").astype(str)
        else:
            frame[column] = pd.to_numeric(frame[column], errors="coerce")

    model = CatBoostRegressor()
    model.load_model(model_path)
    prediction = float(model.predict(frame)[0])
    if metadata["selected_config"]["log_target"]:
        prediction = float(np.expm1(prediction))
    if not np.isfinite(prediction) or prediction < 0:
        raise RuntimeError(f"Invalid model prediction: {prediction}")

    print(json.dumps({
        "segment": args.segment,
        "predicted_monthly_total_rent_vnd": round(prediction, 2),
        "currency": "VND",
        "unit": "property/month",
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
