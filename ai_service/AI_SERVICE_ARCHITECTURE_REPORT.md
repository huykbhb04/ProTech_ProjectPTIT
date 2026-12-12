# Smart PropTech `ai_service` — Architecture and File Inventory

**Report date:** 2026-12-12  
**Scope:** `D:\DA\ProTech_ProjectPTIT-hieu\ai_service`  
**Purpose:** Record the actual post-cleanup layout, runtime boundaries, retained research artifacts, dependency risks, verification results, and remaining cleanup work.

> This report describes the current checkout as verified on 2026-12-12. It does not claim that every historical cleanup task completed successfully. Paths and statements below distinguish active runtime files, independent experiments, archives, stale documentation, and unresolved references.

---

## 1. Executive summary

`ai_service` currently contains four logically separate areas:

1. **General AI runtime** — [`main.py`](main.py) for OCR, meter reading, amenity image verification, and roommate matching.
2. **Price API** — [`api/price_api.py`](api/price_api.py), which currently attempts to load only the V6 runtime from [`fallback_v6/`](fallback_v6/).
3. **V6 fallback bundle** — [`fallback_v6/`](fallback_v6/), containing the four packaged V6 CatBoost artifacts, their manifest/promotion evidence, and the inference code needed to load and predict.
4. **Independent ML-new research system** — [`smart_proptech_ml_new/`](smart_proptech_ml_new/), containing clean datasets, four independent CatBoost models, offline prediction/training scripts, reports, and an isolated TabPFN experiment.

There is also a **V6 archive** in [`v6_archive/`](v6_archive/) containing trusted data and historical model-selection evidence. It is not part of the runtime path.

### Verified current state

- `fallback_v6` exists and contains four model artifacts, metadata, manifest, promotion record, and inference code.
- All four V6 segments load successfully.
- All four V6 artifact hashes match both `v6_manifest.json` and `V6_PROMOTION_RECORD.json`.
- One smoke prediction succeeded for each V6 segment.
- `api/price_api.py` compiles successfully.
- All four ML-new CatBoost models load successfully.
- ML-new metadata feature order matches the CatBoost artifact feature order for every segment.
- All four ML-new offline smoke predictions are finite.
- The TabPFN experiment remains physically isolated and is not imported by the API.

### Important unresolved state

- [`api/price_api.py`](api/price_api.py) still contains a large amount of unreachable/legacy V5 code after the V6 branch. The current loader sets `MODEL_TYPE` to `v6_unified` when V6 succeeds, so that code is not used in the verified V6 path; nevertheless, it contains stale symbols and old model references and should not be described as fully removed.
- [`v6_archive/ARCHIVE_MANIFEST.json`](v6_archive/ARCHIVE_MANIFEST.json) contains historical runtime paths (`models/final_production` and `ml/inference`) that no longer describe the current layout.
- [`ML_CLEANUP_REPORT.md`](ML_CLEANUP_REPORT.md) and [`v6_cleanup_inventory.json`](v6_cleanup_inventory.json) are pre-/mid-cleanup documents and contain historical paths. They should be retained as audit history or explicitly marked obsolete; they are not authoritative runtime configuration.
- [`ml/config/paths.py`](ml/config/paths.py) still defines legacy `models/`, `data/processed`, and `tests` paths even though those directories are absent or no longer the active V6 locations.
- Frontend and backend business logic were intentionally not changed. Their integration contract remains a future task owned jointly with the teammate changing those systems.

---

## 2. Actual top-level tree

The meaningful non-virtual-environment tree currently is:

```text
ai_service/
├── main.py
├── start_ai.bat
├── requirements.txt
├── requirements-v6-final.txt
├── requirements-v6-final.lock.txt
├── api/
│   ├── __init__.py
│   ├── price_api.py
│   └── test_predict.py
├── fallback_v6/
│   ├── inference/
│   │   ├── __init__.py
│   │   ├── v6_contract.py
│   │   ├── v6_group_oof.py
│   │   ├── v6_builder.py
│   │   ├── v6_builder_v3_1.py
│   │   └── v6_runtime.py
│   ├── models/
│   │   ├── v6_manifest.json
│   │   ├── V6_PROMOTION_RECORD.json
│   │   ├── FINAL_PACKAGE_REPORT.json
│   │   ├── room_final_raw_mae.pkl
│   │   ├── room_final_raw_mae.meta.json
│   │   ├── mini_apartment_g1_final_raw_mae.pkl
│   │   ├── mini_apartment_g1_final_raw_mae.meta.json
│   │   ├── apartment_final_raw_mae.pkl
│   │   ├── apartment_final_raw_mae.meta.json
│   │   ├── house_final_raw_mae.pkl
│   │   └── house_final_raw_mae.meta.json
│   └── metadata/
│       ├── room_final_raw_mae.meta.json
│       ├── mini_apartment_g1_final_raw_mae.meta.json
│       ├── apartment_final_raw_mae.meta.json
│       └── house_final_raw_mae.meta.json
├── v6_archive/
│   ├── ARCHIVE_MANIFEST.json
│   ├── clean_dataset_v6_trusted.csv
│   ├── clean_dataset_v6_audit.json
│   ├── dataset_schema.md
│   ├── ml_v6_five_model_benchmark.json
│   ├── FINAL_CATBOOST_PRODUCT_REPORT.md
│   └── FINAL_MODEL_SELECTION.md
├── data/
│   └── raw/
│       └── raw_crawled_v5.csv
├── ml/
│   ├── __init__.py
│   └── config/
│       ├── __init__.py
│       ├── geo_constants.py
│       └── paths.py
├── smart_proptech_ml_new/
│   ├── README.md
│   ├── SOURCE_COPY_MANIFEST_v2.json
│   ├── source/excel/*.xlsx
│   ├── src/__init__.py
│   ├── src/config/__init__.py
│   ├── src/config/geo_constants.py
│   ├── extract_excel_v6_features.py
│   ├── extracted_v6/*
│   ├── build_clean_datasets.py
│   ├── datasets/*
│   ├── train_catboost.py
│   ├── evaluate_catboost_stability.py
│   ├── predict_catboost.py
│   ├── models/*/model.cbm
│   ├── models/*/metadata.json
│   ├── reports/catboost_results.json
│   ├── reports/catboost_stability.json
│   └── tabpfn_experiment/
│       ├── README.md
│       ├── requirements.txt
│       ├── train.py
│       ├── models/*/model.joblib
│       └── results/{metrics.csv,details.json}
├── ML_CLEANUP_REPORT.md
└── v6_cleanup_inventory.json
```

The `.venv` directories are local environments and are intentionally omitted from the logical source tree. They are not application source or model artifacts.

---

## 3. Runtime architecture

### 3.1 General AI service: `main.py`

[`main.py`](main.py) is the existing FastAPI application for non-price AI capabilities:

- Vietnamese OCR for citizen ID cards: `POST /ocr/cccd`.
- Meter OCR and monotonic-reading validation: `POST /ocr/meter`.
- Image-based amenity verification using MobileNet: `POST /verify-amenity`.
- Roommate matching endpoints in the lower part of the file.
- CORS configuration and eager loading of PaddleOCR and MobileNet models.

This file is separate from the price API. It must not be treated as the implementation of the V6 price runtime.

### 3.2 Price service entry point: `api/price_api.py`

[`api/price_api.py`](api/price_api.py) exposes the price-oriented FastAPI service:

- `GET /`, `/health`, `/api/health`.
- `GET /model-status`.
- `GET /valid-options`, `/valid-districts`, `/feature-schema`.
- `POST /predict-price` and compatibility aliases.
- Authenticated `POST /reload-model` using `PRICE_API_ADMIN_TOKEN`.

The active loader resolves:

```text
V6_MODEL_DIR environment variable
        ↓ if unset
ai_service/fallback_v6/models/
        ↓
V6_PROMOTION_RECORD.json + v6_manifest.json verification
        ↓
fallback_v6.inference.v6_runtime.V6InferenceRuntime
```

The loader verifies the promotion record, manifest, artifact location, and SHA-256 for each ready segment before loading the runtime.

### 3.3 V6 inference flow

```text
HTTP request
  → Pydantic PricePredictRequest validation
  → room_type segment lookup
  → V6InferenceRuntime.predict(payload)
  → raw row construction
  → V6FeatureBuilderV31.transform()
  → additional missingness/layout features
  → categorical/numeric contract ordering
  → packaged CatBoost model
  → raw-price identity retransformation
  → rounding and bounds
  → heuristic ±10% range + model metadata + optional explanation
```

The V6 runtime intentionally preserves missing numeric inputs as `NaN`; it does not turn an omitted numeric field into an observed negative. Categorical missing values are normalized to `unknown` for model inference.

---

## 4. V6 fallback contents

### `fallback_v6/inference/`

- [`v6_runtime.py`](fallback_v6/inference/v6_runtime.py) — bundle loader, readiness status, payload-to-feature conversion, prediction, retransformation, limitations, and CatBoost SHAP-style explanation.
- [`v6_builder.py`](fallback_v6/inference/v6_builder.py) — core V6 feature builder and builder state restoration.
- [`v6_builder_v3_1.py`](fallback_v6/inference/v6_builder_v3_1.py) — lifecycle/versioned builder used by the packaged artifacts.
- [`v6_contract.py`](fallback_v6/inference/v6_contract.py) — V6 feature contract and profile compatibility checks.
- [`v6_group_oof.py`](fallback_v6/inference/v6_group_oof.py) — grouped out-of-fold/statistical support used by V6 feature construction.
- [`__init__.py`](fallback_v6/inference/__init__.py) — package exports.

### `fallback_v6/models/`

Each `.pkl` is a packaged V6 model bundle, not a standalone raw CatBoost file. It contains the model plus the profile/builder state and feature metadata needed by `V6InferenceRuntime`.

| Segment | Artifact | Status | Limitation |
|---|---|---|---|
| Phòng trọ | `room_final_raw_mae.pkl` | `READY` | None recorded |
| Căn hộ mini | `mini_apartment_g1_final_raw_mae.pkl` | `READY_WITH_TAIL_LIMITATION` | Missing bedrooms/bathrooms/floor in newer data |
| Căn hộ chung cư | `apartment_final_raw_mae.pkl` | `READY_WITH_TAIL_LIMITATION` | CatBoost did not beat Ridge control; project information limited |
| Nhà nguyên căn | `house_final_raw_mae.pkl` | `READY_WITH_TAIL_LIMITATION` | Missing land area, frontage, alley width, repair condition; error remains high |

- `v6_manifest.json` — authoritative package metadata: contract version, builder lifecycle, source checksum, segments, artifact hashes, statuses, and limitations.
- `V6_PROMOTION_RECORD.json` — promotion/approval record and second copy of segment artifact hashes.
- `FINAL_PACKAGE_REPORT.json` — packaging evidence from the historical final-production location; its destination paths are historical and should not be used as current configuration.

### `fallback_v6/metadata/`

Copies of the per-segment `.meta.json` files. The runtime does not need these copies for the verified load path because the packaged `.pkl` artifacts and manifest contain the required runtime state. Keep them as release evidence unless a future explicit cleanup removes the duplication after checking consumers.

### V6 verification performed

The following checks passed:

- API module compilation.
- Manifest and promotion record readable.
- Four artifacts exist.
- Four artifact hashes match both manifest and promotion record.
- V6 runtime `ready == true`.
- Four segments loaded with no segment errors.
- One finite prediction for each segment:
  - Phòng trọ: `2,800,000 VND`.
  - Căn hộ mini: `5,600,000 VND`.
  - Căn hộ chung cư: `11,300,000 VND`.
  - Nhà nguyên căn: `14,750,000 VND`.

These are smoke-test outputs, not benchmark claims.

---

## 5. ML-new system

### Status and isolation

[`smart_proptech_ml_new/`](smart_proptech_ml_new/) is an independent academic/research system. It has not been integrated into the API. It does not import V6 runtime code and does not alter the original source Excel files, extracted datasets, V6 artifacts, frontend, or backend.

### Source and extraction

- [`source/excel/`](smart_proptech_ml_new/source/excel/) — four original source workbooks, one per segment. These are protected source inputs.
- [`SOURCE_COPY_MANIFEST_v2.json`](smart_proptech_ml_new/SOURCE_COPY_MANIFEST_v2.json) — source-copy integrity evidence.
- [`extract_excel_v6_features.py`](smart_proptech_ml_new/extract_excel_v6_features.py) — extracts structured fields and utility evidence from source workbooks.
- [`src/config/geo_constants.py`](smart_proptech_ml_new/src/config/geo_constants.py) — ML-new geographic constants.
- [`extracted_v6/`](smart_proptech_ml_new/extracted_v6/) — extraction outputs:
  - `all_listings_with_extracted_features.csv` — all extracted rows.
  - `unique_listings_with_extracted_features.csv` — deduplicated source used by the clean builder.
  - `extraction_summary.json` — extraction statistics.
  - `utility_coverage.csv` — utility extraction coverage summary.

### Dataset construction

[`build_clean_datasets.py`](smart_proptech_ml_new/build_clean_datasets.py) reads the deduplicated extracted CSV and produces:

- `datasets/room_dataset.csv`: **3,895** rows.
- `datasets/mini_apartment_dataset.csv`: **1,094** rows.
- `datasets/house_dataset.csv`: **349** rows.
- `datasets/apartment_dataset.csv`: **211** rows.
- `datasets/quarantine.csv`: **1,104** rejected/suspicious rows retained for audit.
- `datasets/feature_dictionary.json`: feature meanings/types.
- `datasets/quality_report.json`: source checksum, row counts, rejection reasons, and quality evidence.

The builder performs price parsing/conflict checks, segment scope checks, duplicate checks, and quarantine rather than silently accepting suspicious rows. The model target is `monthly_total_rent_vnd`.

### CatBoost training and evaluation

- [`train_catboost.py`](smart_proptech_ml_new/train_catboost.py) — deterministic approximately 70/15/15 split, controlled candidates, validation selection, train+validation refit, and one final test evaluation.
- [`evaluate_catboost_stability.py`](smart_proptech_ml_new/evaluate_catboost_stability.py) — three development-seed stability evaluation without reading the final test split.
- [`predict_catboost.py`](smart_proptech_ml_new/predict_catboost.py) — offline one-row inference using model metadata; it does not call the API.
- [`models/<segment>/model.cbm`](smart_proptech_ml_new/models/) — four CatBoost artifacts.
- [`models/<segment>/metadata.json`](smart_proptech_ml_new/models/) — feature order, categorical fields, split metadata, selected candidate, and validation candidate evidence.
- [`reports/catboost_results.json`](smart_proptech_ml_new/reports/catboost_results.json) — test metrics and candidate results.
- [`reports/catboost_stability.json`](smart_proptech_ml_new/reports/catboost_stability.json) — mean/std stability metrics.
- [`README.md`](smart_proptech_ml_new/README.md) — rerun instructions, metrics, limitations, and integration prerequisites.

### Current CatBoost test metrics

| Segment | Selected model | MAE | RMSE | WAPE | R² |
|---|---|---:|---:|---:|---:|
| room | `baseline_log` | 613,222 | 868,338 | 18.48% | 0.464 |
| mini_apartment | `baseline_raw` | 585,943 | 859,338 | 13.22% | 0.596 |
| house | `baseline_log` | 3,532,857 | 5,665,366 | 32.17% | 0.307 |
| apartment | `baseline_log` | 1,955,288 | 2,814,743 | 22.01% | 0.554 |

These are offline research metrics. They do not mean the models are API-approved.

### ML-new artifact verification performed

For each segment:

- Dataset row count matches `metadata.json`.
- Every metadata feature exists in the corresponding dataset.
- CatBoost artifact feature count matches metadata.
- CatBoost feature order matches metadata feature order.
- Artifact loads successfully.
- One offline prediction is finite.

The verified selected candidates are:

- room: `baseline_log`.
- mini_apartment: `baseline_raw`.
- house: `baseline_log`.
- apartment: `baseline_log`.

---

## 6. Independent TabPFN experiment

[`smart_proptech_ml_new/tabpfn_experiment/`](smart_proptech_ml_new/tabpfn_experiment/) is intentionally isolated from both the API and CatBoost system.

- [`train.py`](smart_proptech_ml_new/tabpfn_experiment/train.py) — trains and evaluates TabPFN for the four existing clean datasets.
- [`requirements.txt`](smart_proptech_ml_new/tabpfn_experiment/requirements.txt) — isolated experiment dependencies, including `tabpfn==10.2.0` and `scikit-learn==1.7.2`.
- `models/<segment>/model.joblib` — four TabPFN artifacts.
- `results/metrics.csv` and `results/details.json` — metrics, timing, sampling, and artifact paths.
- `README.md` — environment, CPU limitation, room sampling limitation, results, rerun command, and token-handling warning.
- `.venv/` — local experiment-only Python environment; not a production dependency source.

TabPFN is not imported by `api/price_api.py`, and the exposed token was not written to repository files. The experiment remains a comparison/demo artifact, not a production replacement.

---

## 7. Data, archive, and dependency files

### `data/raw/raw_crawled_v5.csv`

The remaining root raw crawl file. It is not used by the verified V6 fallback load and is not the source of the ML-new clean datasets. It should be retained as project source/history unless a separate data-retention decision is made.

### `v6_archive/`

This is a non-runtime archive of trusted V6 data and release evidence. It contains no packaged runtime model artifacts. `ARCHIVE_MANIFEST.json` records checksums, but its `runtime_note` and `source_dataset` fields contain historical paths and should be updated or explicitly labeled historical in a later documentation-only pass.

### `requirements.txt`

The broad service dependency list for the existing OCR/image/matching service plus legacy ML packages. It currently includes `tabpfn==2.2.1`, while the isolated TabPFN experiment uses `10.2.0`; therefore the root requirements file must not be treated as the experiment environment specification.

### `requirements-v6-final.txt` and `.lock.txt`

Pinned V6-era dependency records. They are useful release evidence but include packages not required by the current V6 loader and may include historical research dependencies. Do not install them into the main environment without an explicit environment/reproducibility decision.

### `.venv/`

The root `ai_service/.venv` is a local environment used for service/runtime verification. It is not source code and should not be committed or copied into deployment artifacts.

---

## 8. Dependency map

```text
main.py
  ├── PaddleOCR
  ├── MobileNet / torchvision
  ├── OpenCV / Pillow
  ├── scikit-learn / geopy
  └── roommate matching utilities

api/price_api.py
  ├── FastAPI / Pydantic / CORS
  ├── pandas / joblib / hashlib
  └── fallback_v6.inference.v6_runtime
       ├── fallback_v6.inference.v6_builder_v3_1
       ├── fallback_v6.inference.v6_builder
       ├── fallback_v6.inference.v6_contract
       ├── fallback_v6.inference.v6_group_oof
       └── fallback_v6/models/*.pkl + manifest + promotion record

smart_proptech_ml_new/ (offline only)
  ├── source Excel
  ├── extraction script
  ├── clean dataset builder
  ├── CatBoost training/evaluation/predictor
  └── tabpfn_experiment/.venv (isolated)
```

There is no verified runtime dependency from `api/price_api.py` to `smart_proptech_ml_new/`. This is intentional until a separate CatBoost API integration is approved.

---

## 9. Retention and cleanup decisions

### Keep as active runtime

- `main.py` and its existing service dependencies.
- `api/price_api.py`.
- Entire `fallback_v6/inference/` package.
- `fallback_v6/models/` artifacts, manifest, promotion record, and package evidence.
- `fallback_v6/metadata/` until duplicate-consumer analysis is completed.
- `start_ai.bat`.

### Keep as independent ML-new research/product-candidate area

- Original Excel source files.
- Extraction outputs.
- Clean datasets and quarantine.
- Four CatBoost models and metadata.
- Training/evaluation/predictor scripts.
- CatBoost reports and README.
- TabPFN experiment, artifacts, results, README, and isolated environment.

### Keep as archive/audit evidence

- `v6_archive/` contents.
- `ML_CLEANUP_REPORT.md` and `v6_cleanup_inventory.json`, but mark them as historical if they are kept in the repository.
- Requirements lock/evidence files, subject to later environment cleanup.

### Do not remove without a separate explicit pass

- `api/price_api.py` legacy V5 branches. They are stale and inconsistent with the V6-only loader, but editing/removing them changes API source and was outside the current approved scope.
- `ml/config/paths.py` and `ml/config/geo_constants.py`. They appear legacy/unreferenced by the verified V6 path, but may be used by teammate code or future integration.
- `data/raw/raw_crawled_v5.csv`.
- Duplicate V6 metadata files.
- Any `.venv` directory unless the user explicitly wants local environments removed.

### Confirmed absent from the current checkout

- `ai_service/models/`.
- `ai_service/tests/`.
- `fallback_v6` was initially not found by a narrow search, but direct verification confirmed it exists and is complete.

---

## 10. Verification log

| Check | Result |
|---|---|
| `api/price_api.py` compilation | Passed |
| V6 manifest readable | Passed |
| V6 promotion record readable | Passed |
| Four V6 artifacts present | Passed |
| Four V6 hashes match manifest | Passed |
| Four V6 hashes match promotion record | Passed |
| V6 runtime loads all four segments | Passed |
| V6 four-segment smoke predictions | Passed |
| Four ML-new CatBoost models load | Passed |
| ML-new metadata/dataset row counts | Passed |
| ML-new feature order matches artifacts | Passed |
| ML-new four-segment offline predictions | Passed |
| TabPFN API integration | Intentionally not performed |
| CatBoost API integration | Intentionally not performed |
| Frontend/backend modifications | Intentionally not performed |
| Full OCR/image service startup | Not run in this pass |
| End-to-end HTTP test against a live server | Not run in this pass |

---

## 11. ML-new CatBoost API deployment preparation

After the original inventory report, ML-new CatBoost was connected to the price API as a separate candidate tier.

### New runtime files

- [`smart_proptech_ml_new/inference/feature_adapter.py`](smart_proptech_ml_new/inference/feature_adapter.py) — maps the API payload to the exact feature order from each segment metadata file. It implements explicit utility precedence, conservative title/description evidence extraction, negation handling, numeric `NaN` preservation, and categorical `__MISSING__` handling.
- [`smart_proptech_ml_new/inference/catboost_runtime.py`](smart_proptech_ml_new/inference/catboost_runtime.py) — loads all four `.cbm` artifacts, verifies model feature order against metadata, and provides prediction/status methods.
- [`smart_proptech_ml_new/inference/__init__.py`](smart_proptech_ml_new/inference/__init__.py) — package exports.
- [`deployment/ml_new_catboost_manifest.json`](deployment/ml_new_catboost_manifest.json) — candidate tier manifest.
- [`deployment/ML_NEW_CATBOOST_DEPLOYMENT.md`](deployment/ML_NEW_CATBOOST_DEPLOYMENT.md) — deployment contract and promotion gates.

- `ML-new` numeric aliases from API fields (`bedrooms`, `bathrooms`, `floor`, `total_floors`) to dataset fields with `_extracted` suffix were verified after the initial integration check.
- The adapter records explicit field provenance for those mapped numeric values.

### API tier behavior

[`api/price_api.py`](api/price_api.py) now:

1. Loads ML-new CatBoost when `ML_NEW_CATBOOST_ENABLED` is not disabled.
2. Loads and verifies V6 independently at startup.
3. Uses `ml_new_catboost` as the active prediction tier when both are ready.
4. Uses V6 as the prediction fallback when ML-new inference fails.
5. Exposes both tier statuses through `/health` and `/model-status`.
6. Supports `ML_NEW_MODEL_DIR` and `V6_MODEL_DIR` environment overrides.
7. Keeps TabPFN, frontend, backend business logic, source Excel, extracted datasets, and V6 artifacts separate.

Default configuration for this checkout:

```text
ML_NEW_CATBOOST_ENABLED=1
ML_NEW_MODEL_DIR=<ai_service>/smart_proptech_ml_new/models
V6_MODEL_DIR=<ai_service>/fallback_v6/models
```

### Deployment verification completed

- The modified API and new runtime modules compile.
- ML-new runtime loads all four segments.
- V6 runtime loads all four segments and remains ready as fallback.
- API import reports `ml_new_catboost_with_v6_fallback`.
- `/health` reports ML-new active and V6 fallback ready.
- `/model-status` reports selected candidates and both tier states.
- Direct Price API prediction tests passed for room, mini apartment, and house.
- Description utility extraction and explicit-value priority were verified.
- Negated text such as `không có tủ lạnh` and `không có điều hòa` was not treated as positive evidence.

### Remaining deployment gates

This is technically integrated but should still be treated as a **candidate deployment** until:

- the teammate's final frontend/backend request contract is approved;
- a live HTTP canary is run against the actual service process;
- the V6 fallback path is tested by intentionally disabling or making ML-new unavailable in an isolated environment;
- reload behavior is tested with the admin token;
- business acceptance is recorded for the new model outputs and limitations.

The old V5 branches still exist lower in `price_api.py` and are not part of the verified ML-new/V6 path. Removing them is a separate API cleanup decision.

## 13. Deployment preparation files

- [`deployment/ML_NEW_CATBOOST_DEPLOYMENT.md`](deployment/ML_NEW_CATBOOST_DEPLOYMENT.md) — tier contract, input policy, and promotion gates.
- [`deployment/ml_new_catboost_manifest.json`](deployment/ml_new_catboost_manifest.json) — four-segment candidate manifest.
- [`deployment/requirements-price-runtime.txt`](deployment/requirements-price-runtime.txt) — minimal price-runtime dependency set with pinned CatBoost.
- [`deployment/DEPLOY_PRICE_API.md`](deployment/DEPLOY_PRICE_API.md) — startup, health checks, prediction smoke test, feature flag, reload, and fallback procedures.

The final verification confirmed:

- active default: `ml_new_catboost_with_v6_fallback`;
- ML-new active tier: `ml_new_catboost`;
- V6 runtime ready for all four fallback segments;
- active prediction succeeds;
- forced V6 prediction succeeds;
- isolated ML-new inference failure switches a request to V6 with explicit fallback metadata;
- `ML_NEW_CATBOOST_ENABLED=0` selects V6 directly;
- all model feature orders still match their metadata.

## 14. Canonical directory migration

The approved physical migration is complete. The canonical tree is now:

- `app/price_api/` — Price API source and ML-new inference adapter.
- `app/general_ai/` — OCR/amenity/matching source.
- `app/shared/` — shared runtime constants.
- `app/artifacts/v6_fallback/bundle/inference/` — importable V6 inference package.
- `artifacts/ml_new_catboost/models/` — four ML-new CatBoost artifacts.
- `artifacts/v6_fallback/bundle/` — V6 model bytes, metadata, manifest, promotion record, and inference source.
- `research/ml_new/project/` — Excel sources, extracted data, clean datasets, training scripts, reports, and TabPFN experiment.
- `research/v6/archive/release_evidence/` — V6 historical archive.
- `compatibility/` — transitional wrappers for old API/geographic imports.

All source workbook, dataset, model, and archive contents were moved without deletion. The canonical entrypoint is `app.price_api.app:app`; `start_price_api.bat` uses that path.

### Canonical HTTP verification

- Canonical server started successfully.
- `/health`: HTTP 200, healthy, ML-new active, V6 ready fallback.
- `/model-status`: HTTP 200, success.
- `/predict-price`: HTTP 200, ML-new prediction succeeded.
- Direct canonical import loaded all four ML-new segments and all four V6 segments.
- V6 promotion hashes remained valid after migration.
- Test server was stopped after verification.

## 15. Recommended future sequence

1. Remove transitional compatibility wrappers only after external callers migrate to `app.*` imports.
2. Decide separately whether to remove or archive the remaining legacy V5 branches in `app/price_api/app.py`.
3. Update teammate-owned frontend/backend request mapping against `app.price_api.app:app`.
4. Promote ML-new from candidate to final only after business acceptance.
