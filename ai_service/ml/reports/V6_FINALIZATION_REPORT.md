# V6 Finalization Report

Date: 2026-12-01
Status: **COMPLETED WITH LIMITATIONS**

## Execution boundary

The six requested tasks were executed in order. V5.5/V5.4 artifacts and rollback paths were preserved. The consumed final holdout was not used for tuning or TabPFN selection. Mini Apartment/G1 and House remain explicitly `NOT_READY`; no substitute segment model was introduced.

## Task status

| Task | Status | Evidence |
|---|---|---|
| 1. Lock isolated V6 environment | **PASS** | `.venv-v6-final`, Python 3.11.9, pinned imports pass, resolved lock exported. |
| 2. Rebuild / verify artifacts | **PASS_WITH_LIMITATIONS** | Room and Apartment load/predict; Ridge rebuilt under sklearn 1.6.1 and no longer emits serialization warnings. Previous Apartment artifact preserved. |
| 3. Promotion record & registry | **PASS** | Manifest, promotion record, registry, dataset hash and artifact hashes are consistent. |
| 4. Clean runtime/API smoke tests | **PASS_WITH_LIMITATIONS** | Uvicorn HTTP tests pass for health, model-status, Room prediction, NOT_READY, and invalid JSON. TestClient was unavailable because `httpx2` installation was blocked. |
| 5. Node/React error contract | **PASS_WITH_LIMITATIONS** | No-fabrication backend error path, NOT_READY propagation, frontend unavailable state, heuristic-range wording, Node startup and frontend build pass. Authenticated proxy E2E was not executed because no test token was available. |
| 6. TabPFN V6 experiment | **PASS — RETAIN EXISTING MODELS** | Development-only grouped OOF completed for Room and Apartment; TabPFN did not improve approved models and was not promoted. |

## Task 1 — locked environment

### Environment

- Isolated venv: `.venv-v6-final/`.
- Python: `3.11.9`.
- NumPy: `2.4.6`.
- pandas: `2.3.3`.
- SciPy: `1.17.1`.
- scikit-learn: `1.6.1`.
- CatBoost: `1.2.10`.
- XGBoost: `3.2.0`.
- LightGBM: `4.7.0`.
- TabPFN: `2.2.1`.
- PyTorch: `2.15.0+cpu`.
- FastAPI: `0.162.4`.
- Uvicorn: `0.54.0`.
- Pydantic: `2.14.3`.
- Joblib: `1.6.0`.

Evidence files:

- [requirements-v6-final.txt](requirements-v6-final.txt)
- [requirements-v6-final.lock.txt](requirements-v6-final.lock.txt)

The lock was installed and import-verified inside the isolated venv. Global Python was not upgraded.

## Task 2 — artifacts

### Authoritative source

- `models/v6_production/v6_manifest.json`
- `ml/inference/v6_runtime.py`
- `ml/features/v6_contract.py`
- `ml/features/v6_builder_v3_1.py`
- `ml/features/v6_group_oof.py`

### Enabled segments

| Segment | Model | Status |
|---|---|---|
| Room | CatBoost `cb_d5_lr05_i300_l2_12` | READY |
| Apartment | Ridge `alpha=10` + conditional smearing | READY_WITH_TAIL_LIMITATION |
| Mini Apartment/G1 | None | NOT_READY / NO_CLEAR_WINNER |
| House | None | NOT_READY / TENTATIVE |

### Ridge compatibility rebuild

The active Apartment Ridge artifact had been serialized under sklearn `1.9.1` while the locked TabPFN-compatible environment uses sklearn `1.6.1`. The Ridge model was rebuilt with the same approved configuration `alpha=10.0`, the same `v6_foundation_3` contract, the same development partition of 495 rows, and the same excluded final holdout of 124 rows.

Rebuild script:

- `ml/evaluation/rebuild_v6_ridge.py`

New artifact:

- `models/v6_production/apartment_v6_v6_final.pkl`
- `models/v6_production/apartment_v6_v6_final.meta.json`

SHA256:

`5765257729a6616fafb093479775833bb0385ebc42e6556a4d6178593c9c3cbc`

The previous `models/v6_production/apartment_v6.pkl` was preserved for rollback. The rebuilt artifact loads without sklearn compatibility warnings and passes pickle round-trip prediction parity.

### Artifact verification

In the locked venv:

- Manifest load: PASS.
- Contract version: `v6_foundation_3` — PASS.
- Builder lifecycle: `v6_builder_v3_1` — PASS.
- Profile fingerprints: PASS.
- Room prediction: PASS.
- Apartment prediction: PASS.
- Mini/House readiness: explicit NOT_READY — PASS.

## Task 3 — promotion record and registry

Created:

- `models/v6_production/V6_PROMOTION_RECORD.json`

Updated:

- `models/metadata/registry.json`
- `models/v6_production/v6_manifest.json`

Promotion record includes:

- Contract version and all profile fingerprints.
- Builder version.
- Dataset SHA256.
- Artifact SHA256.
- Locked environment versions.
- Git revision.
- Model configurations.
- Segment readiness.
- Training provenance.
- Rollback preservation status.

The promotion status is intentionally partial:

`VERIFIED_PARTIAL_V6_RUNTIME_NOT_FULL_FOUR_SEGMENT_PRODUCTION`

No Mini Apartment/G1 or House artifact is marked production.

## Task 4 — runtime/API smoke tests

A real Uvicorn server was started from `.venv-v6-final` on an isolated port.

Passed checks:

- `GET /health`: healthy, `v6_unified`.
- `GET /model-status`: Room and Apartment loaded; Mini/House NOT_READY.
- `POST /predict-price` Room: HTTP 200, valid price and model metadata.
- `POST /predict-price` Mini Apartment: HTTP 503, `SEGMENT_NOT_READY`.
- Invalid JSON: HTTP 422.
- No V5/V5.4 fallback was used by the V6 runtime path.

Observed Room smoke prediction:

- `4,800,000 VND/month`.
- Readiness: `READY`.
- Algorithm: CatBoost.
- Fallback: false.

The current FastAPI TestClient could not be used because the installed Starlette version requires `httpx2`; package installation was blocked. Direct HTTP testing through Uvicorn was used instead.

## Task 5 — Node/React contract

### Backend

`server/src/controllers/aiController.js` now uses the V6 error contract:

- `SEGMENT_NOT_READY` is forwarded as HTTP 503.
- Validation errors return HTTP 422.
- Model unavailable returns HTTP 503.
- Timeout returns HTTP 504.
- AI service offline returns HTTP 503.
- No rule-based market-price fabrication is returned.

The existing protected route remains:

`POST /api/ai/predict-price`

A model-status route is available:

`GET /api/ai/price-model-status`

### Frontend

`client/src/components/ai/AiPriceSuggestionWidget.jsx`:

- Displays an explicit unavailable state for NOT_READY segments.
- Allows the user to continue entering/saving a listing.
- Displays actual model metadata in the result heading.
- Labels the ±10% range as a reference heuristic, not a calibrated confidence interval.
- Displays model limitations returned by the API.

- Full repository suite in the locked venv: **42 tests ran, 1 unrelated import error**. The failure is `tests/test_crawler_tri_state.py` because `bs4` is not included in the V6 serving/TabPFN lock. V6 contract/runtime tests passed; this is not reported as a full-suite pass.
## Task 6 — TabPFN V6 experiment

Experiment output:

- `ml/reports/V6_TABPFN_V6_EXPERIMENT.json`
- `ml/evaluation/run_v6_tabpfn_experiment.py`

Design:

- TabPFN API: current `TabPFNRegressor` from `tabpfn==2.2.1`.
- V6 Foundation v3 features.
- Room and Apartment only, because these are the eligible approved segments.
- Three grouped development folds.
- Fold-local V6 builder and target-derived features.
- Log target with consistent inverse transformation.
- Final holdout used: **false**.
- No obsolete V5 TabPFN artifact was loaded.

### Results

| Segment | Approved model MAE | TabPFN MAE | Approved model WAPE | TabPFN WAPE | Decision |
|---|---:|---:|---:|---:|---|
| Room | 692,810 | 712,512 | 20.49% | 21.07% | Retain CatBoost |
| Apartment | 2,129,325 | 2,187,356 | 23.96% | 24.62% | Retain Ridge |

TabPFN also had higher prediction latency:

- Room: approximately `80.5 ms/row`.
- Apartment: approximately `54.1 ms/row`.

TabPFN did not show clear reproducible improvement, so it was not promoted and no blend weights were introduced.

## Remaining limitations

1. Mini Apartment/G1 remains `NO_CLEAR_WINNER`.
2. House remains `NOT_READY` because the dataset lacks reliable physical house features.
3. Apartment high-price tail remains limited above `20M VND`.
4. User-entered ward provenance is still an API semantic limitation: the current request path labels supplied ward as structured evidence. This was not changed in this finalization scope.
5. Authenticated Node-to-FastAPI E2E was not run without a test token.
6. TestClient smoke tests require `httpx2`; direct Uvicorn HTTP tests passed instead.
7. V5.5/V5.4 remain preserved and were not switched or deleted.

## Changed files

- `.venv-v6-final/` — isolated environment.
- `requirements-v6-final.txt` — direct pins.
- `requirements-v6-final.lock.txt` — resolved lock.
- `ml/evaluation/rebuild_v6_ridge.py` — deterministic Ridge rebuild.
- `ml/evaluation/run_v6_tabpfn_experiment.py` — focused development-only experiment.
- `models/v6_production/apartment_v6_v6_final.pkl` — verified rebuilt artifact.
- `models/v6_production/apartment_v6_v6_final.meta.json` — provenance metadata.
- `models/v6_production/v6_manifest.json` — points Apartment to versioned artifact.
- `models/v6_production/V6_PROMOTION_RECORD.json` — authoritative promotion record.
- `models/metadata/registry.json` — V6 entries added.
- `client/src/components/ai/AiPriceSuggestionWidget.jsx` — heuristic-range wording.
- `ml/reports/V6_FINALIZATION_REPORT.md` — this report.

## Final decision

V6 is a **verified partial runtime** for Room and Apartment, not a verified four-segment production replacement. The approved Room CatBoost and Apartment Ridge remain selected. TabPFN is installed and evaluated but not promoted. Mini Apartment/G1 and House remain explicitly unavailable rather than receiving fabricated or cross-segment predictions.
