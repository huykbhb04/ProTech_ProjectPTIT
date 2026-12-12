# Final CatBoost Product Report — 2026-12-07

## Product decision

CatBoost is the primary and only promoted algorithm in the final product bundle. LightGBM and XGBoost were used as challengers only; they were not placed in the API.

Final bundle: `ai_service/models/final_production/`

Rollback bundle: `ai_service/models/v6_production/` (preserved)

The API defaults to `final_catboost_product` through `PRICE_API_MODEL_TIER`. `V6_MODEL_DIR` can point to the previous V6 directory for rollback.

## Final CatBoost grouped benchmark

Candidate: 4,493 clean rows after masking 60 floor conflicts and quarantining 15 content duplicates.

| Segment | Final CatBoost config | MAE | WAPE |
|---|---|---:|---:|
| Room | `final_raw_mae_d6` | 701,959 VND | 20.80% |
| Mini apartment | `final_raw_mae_d5` | 937,752 VND | 17.67% |
| Apartment | `final_raw_mae_d5` | 2,162,284 VND | 24.85% |
| House | `final_raw_mae_d5` | 4,398,733 VND | 37.92% |

These are grouped research validation metrics, not a temporal holdout. The dataset has two crawl dates, so final temporal promotion confidence remains limited.

## Challenger comparison

On the same clean candidate and a comparable grouped benchmark:

- Room: CatBoost 713,630 MAE; weighted blend 707,521 MAE.
- Mini: CatBoost 942,326 MAE; weighted blend 937,690 MAE.
- Apartment: CatBoost 2,176,769 MAE; weighted blend 2,164,895 MAE.
- House: CatBoost 4,311,019 MAE; weighted blend 4,313,251 MAE.

The blend was retained as research evidence only. CatBoost remains the product champion as requested, and House clearly favors CatBoost.

## Enrichment decision

Explicit text enrichment recovered:

- Bedrooms: 429 batch rows.
- Bathrooms: 111 batch rows.
- Floor: 61 batch rows.
- Total floors: 144 batch rows.

The quick grouped verification on the enriched candidate produced:

| Segment | Enriched MAE | Final bundle reference |
|---|---:|---:|
| Room | 703,097 | 701,959 |
| Mini apartment | 954,377 | 937,752 |
| Apartment | 2,180,790 | 2,162,284 |
| House | 4,429,135 | 4,398,733 |

Because enrichment did not improve any segment under the verification split, it was not promoted. The enriched candidate remains research-only.

## Runtime changes

- `V6InferenceRuntime` supports both legacy log-price artifacts and final `raw_price_vnd` artifacts.
- SHAP explanation now handles raw-price CatBoost without applying `expm1` to raw values.
- API artifact verification accepts the final promotion record and still validates SHA-256 hashes.
- Final product bundle contains four CatBoost segment artifacts.
- Mini, Apartment and House carry documented limitations in the final manifest.

## Verification

- Data-quality tests: 7/7 pass.
- Python compilation: API, runtime, packaging and promotion scripts pass.
- Candidate runtime: all four segments load and predict; values remain clamped to 500,000–80,000,000 VND.
- Frontend production build: pass.
- Trusted dataset SHA-256 unchanged: `56952055d85681681c4085ed6ea357ebd861146de28da7166aecf45ce121c13c`.
- Previous production artifacts remain preserved.
- API framework smoke was not run because FastAPI/Uvicorn/Pydantic installation was blocked by the environment policy; direct model-runtime smoke passed.

## Git status

The project directory is not a Git repository (`git rev-parse --is-inside-work-tree` fails), so no commit or push can be performed from this checkout. The final bundle and all reports are present locally and ready to be committed after the project is initialized or opened from its actual Git checkout.

## Honest conclusion

The final product is ready as a practical web pricing API with CatBoost as the primary model. The 500k Room/Mini and 1m Apartment/House goals were not reached without fabricating data or using leakage. Further MAE reduction requires more representative multi-source, multi-date listings with land/frontage/project/floor/bedroom/bathroom evidence, not more hyperparameter search alone.
