















## 32. Full phongtro123 Structured Crawl Attempt (2026-12-10)

A new structured sitemap crawler was implemented for Room/Mini/Apartment/House research collection. It uses listing-detail URLs from sitemap XML, extracts structured JSON-LD/address/category fields, deduplicates against trusted URLs/IDs, writes to a unique research run, and never writes trusted/production/final-test data.

Static safety checks passed:

- Sitemap source used.
- No query pagination/filter URLs used.
- Structured address extraction present.
- Structured/category classification present.
- Trusted identity dedup present.
- Research-only output path.
- No final holdout access.

Full execution was **BLOCKED by the local data-exfiltration safety policy** before network collection began. No records, model, dataset, API, manifest or production artifact was changed. The crawler remains unexecuted and no new data sufficiency claim is made.

A compact four-segment development-only comparison tested native CatBoost missing handling against group-median imputation fit within each training fold. No target, final holdout or production asset was used.

| Segment | Native MAE | Group-median MAE | Decision |
|---|---:|---:|---|
| Room | 699,829 | 715,546 | Reject group median |
| Mini Apartment | 863,396 | 918,405 | Reject group median |
| Apartment | 2,214,460 | 2,231,903 | Reject group median |
| House | 4,518,646 | 4,784,815 | Reject group median |

Group-median imputation worsened MAE in all four segments and increased error dispersion in most cases. Decision: retain native missing handling; do not add group-median imputation to V6 production or contract.

Evidence: `ml/research/imputation_compact/`. `final_holdout_used=false`; trusted dataset hash unchanged.

A four-segment development-only experiment compared native missing handling against encoding unconfirmed amenity missing values as `0`. The trusted dataset has zero observed values in all 12 amenity columns, so this was treated strictly as a representation experiment, not as confirmed negative evidence.

Results across 5 seeds × 3 GroupKFold splits:

| Segment | Native missing MAE | Unconfirmed-as-zero MAE | Decision |
|---|---:|---:|---|
| Room | 696,018 | 696,018 | No change; retain native missing |
| Mini Apartment | 861,155 | 861,155 | No change; retain native missing |
| Apartment | 2,213,916 | 2,213,916 | No change; retain native missing |
| House | 4,530,356 | 4,541,716 | Worse; reject |

All other main metrics were identical for Room, Mini and Apartment; House worsened slightly in MAE/WAPE/RMSE. `final_holdout_used=false`; no production, contract or dataset change occurred.

Decision: **Do not convert unconfirmed missing amenities to zero.** Keep `unknown/NaN` semantics. A true zero should only be introduced when the source explicitly confirms absence.

Evidence: `ml/research/phase5/missing_as_zero/`.

The final CatBoost product bundle is present at `models/final_production/` and loads through `ml/inference/v6_runtime.py` with all four segments:

- Room: `final_raw_mae_d6`, READY.
- Mini Apartment: `final_raw_mae_d5`, READY_WITH_TAIL_LIMITATION.
- Apartment: `final_raw_mae_d5`, READY_WITH_TAIL_LIMITATION.
- House: `final_raw_mae_d5`, READY_WITH_TAIL_LIMITATION.

All four artifact hashes match `models/final_production/v6_manifest.json`. Sparse API requests containing district, area and property type returned valid predictions for all four segments; optional fields remained missing rather than being fabricated.

Frontend/backend integration references remain present:

- Frontend: `client/src/services/aiService.js`, `AiPriceSuggestionWidget.jsx`.
- Backend: `server/src/controllers/aiController.js`, `/api/ai/predict-price`.
- AI API: `/health`, `/model-status`, `/predict-price`.

### Remaining rollback blocker

The final product manifest points rollback to `models/v6_production`, which is present. However, the legacy `models/production` V5.5 directory is absent in the current checkout while `api/price_api.py` still contains V5.5 rollback references. V5.4 fallback exists. This is a repository/package completeness blocker for V5.5 rollback, not a V6 model-loading failure; do not claim rollback fully verified until the V5.5 artifacts are restored or the deployment package documents their external location.

A development-only experiment compared the established `log1p(price_vnd)` target against `log1p(price_vnd / area_m2)` for Room and Mini Apartment. Layout was explicitly excluded. The experiment used 5 seeds × 3 grouped folds, `v6_foundation_3`, `v6_builder_v3_1`, and did not use final holdout.

| Segment | Variant | MAE | RMSE | WAPE | R² | Bias | ±20% |
|---|---|---:|---:|---:|---:|---:|---:|
| Room | Baseline log-price | 696,018 | 919,610 | 20.59% | 0.4473 | -137,727 | 56.53% |
| Room | Log price/m² | 723,971 | 1,018,313 | 21.41% | 0.3120 | -91,767 | 54.21% |
| Mini Apartment | Baseline log-price | 861,155 | 1,344,081 | 17.60% | 0.4760 | -135,150 | 67.98% |
| Mini Apartment | Log price/m² | 890,298 | 1,346,810 | 18.20% | 0.4697 | -37,820 | 66.86% |

Price-per-area reduced negative bias but materially worsened MAE/WAPE and accuracy for both segments; Room RMSE and R² degraded substantially. Decision: **REJECT price-per-area target for Room and Mini**. Keep the established log-price target. No production, contract, dataset, API or artifact change was made.

Evidence: `ml/research/phase5/price_per_area_no_layout/`.

A research-only v6.1 candidate was built from the sanitized `zalo_4boxes_parsed.csv` input. The original trusted dataset was not overwritten.

### Candidate construction

- Trusted rows before: 3,227.
- New Zalo rows accepted: 556 (555 Mini Apartment, 1 Room).
- Quarantine rows: 155.
- Schema: 71 columns.
- Exact overlap removed by the available normalized key: 0; identity evidence remains limited because source URLs are not present in the parsed CSV.
- Final holdout used: false.
- Production changed: false.

### Controlled Mini comparison

The same development grouped folds and 5 seeds were used for area/layout arms:

| Arm | Model | MAE (VND) | WAPE | RMSE (VND) | R² | Bias (VND) | ±20% |
|---|---|---:|---:|---:|---:|---:|---:|
| A — area | CatBoost | 1,102,960 | 19.81% | 1,718,947 | 0.465 | -190,797 | 62.43% |
| A — area | Ridge | 1,114,240 | 20.02% | 1,714,991 | 0.465 | -175,772 | 60.11% |
| B — layout | CatBoost | 1,192,142 | 21.41% | 1,941,287 | 0.325 | -243,451 | 59.87% |
| B — layout | Ridge | 1,218,959 | 21.89% | 1,971,356 | 0.303 | -250,866 | 58.09% |
| C — area + layout | CatBoost | **1,030,390** | **18.51%** | **1,630,603** | **0.521** | **-183,706** | **66.38%** |
| C — area + layout | Ridge | 1,079,587 | 19.40% | 1,667,486 | 0.495 | -179,067 | 60.48% |

The best Zalo-combined result (Arm C CatBoost) is still materially worse than the existing Mini development candidate (`cat_d6`, approximately 861,155 VND MAE and 17.60% WAPE). It is therefore **REJECTED for training integration and promotion**.

Evidence:

- `data/processed/clean_dataset_v6_1_trusted.csv` (research candidate only)
- `data/quarantine/clean_dataset_v6_1_quarantine.csv`
- `data/reports/clean_dataset_v6_1_audit.json`
- `ml/research/phase5/zalo_ablation/`

No production, contract, manifest, registry, trusted dataset or final holdout was changed. The existing Mini model decision remains unchanged.

A safe development-only title estimation experiment was completed for all four segments using V31 and GroupKFold. It never used price as an imputation input, never read final holdout, and did not alter trusted data or production.

### Results

| Segment | Baseline MAE | Explicit title estimation MAE | Baseline WAPE | Estimated WAPE | Decision |
|---|---:|---:|---:|---:|---|
| Room | 692,810 | **688,256** | 20.49% | **20.36%** | Research-only improvement |
| Mini Apartment | 865,873 | 870,520 | 17.70% | 17.79% | Reject |
| Apartment | 2,221,220 | 2,226,022 | 25.01% | 25.06% | Reject |
| House | 4,561,138 | 4,594,570 | 43.18% | 43.50% | Reject |

Recovery coverage across validation rows was limited:

- Bedrooms: 169 title recoveries against 1,083 observed values.
- Bathrooms: 32 title recoveries against 838 observed values.
- Floor: 73 title recoveries against 1,066 observed values.
- Total floors: 216 title recoveries against 1,118 observed values.

### Decision

- Keep explicit title estimation as a **Room research-only option**.
- Reject it for Mini Apartment, Apartment and House.
- Do not add estimated values to the V6 contract or production runtime.
- Do not promote the Room research variant without a separate locked validation decision.

Evidence: `ml/research/imputation/`. Final holdout used: false.

A research-only imputation pipeline was prepared for Room, Mini Apartment, Apartment and House. The policy is conservative:

- No price/target imputation.
- No location/coordinate imputation.
- Only explicit title patterns (`1PN`, `2PN`, `1WC`, etc.) may estimate bedrooms/bathrooms/floor fields.
- Estimated values carry missing/source indicators.
- Builder V31 and Group-aware OOF are used per training fold.
- Final holdout is never used.

The experiment execution was **BLOCKED/UNVERIFIED** by the local execution environment before valid metrics were produced. No imputed values were merged into any dataset, no production artifact was changed, and no model decision was made from the failed run.

Research script:

`ml/research/run_four_segment_imputation.py`

Decision: retain existing missing-value handling and production artifacts until the experiment can run successfully and demonstrate reliable feature recovery and model improvement.

A bounded four-segment development-only experiment completed 120 evaluations (5 seeds × 3 folds × baseline/missing-indicator variants), with `final_holdout_used=false`.

| Segment | Baseline MAE | Missing-indicator MAE | Decision |
|---|---:|---:|---|
| Room | 696,018 | 694,248 | Tiny improvement; retain baseline contract |
| Mini Apartment | 861,155 | 863,831 | Reject missing indicators |
| Apartment | 2,213,916 | 2,211,620 | Tiny improvement; no production change |
| House | 4,530,356 | 4,528,026 | Tiny improvement; no production change |

The improvements in Room/Apartment/House are below a meaningful change threshold and do not justify adding indicators to `v6_foundation_3`; Mini worsens. Research evidence remains under `ml/research/phase5/four_segment_missingness/` for reproducibility. No contract, dataset, runtime, API or production artifact was changed.

Four-segment production API smoke verification returned valid predictions with final CatBoost metadata for Room, Mini Apartment, Apartment and House. No final holdout or promotion was performed.

The current branch contains a final CatBoost product bundle at `models/final_production/` with four segment artifacts:

- Room: `final_raw_mae_d6`, READY.
- Mini Apartment: `final_raw_mae_d5`, READY_WITH_TAIL_LIMITATION.
- Apartment: `final_raw_mae_d5`, READY_WITH_TAIL_LIMITATION.
- House: `final_raw_mae_d5`, READY_WITH_TAIL_LIMITATION.

The production API loaded the final bundle through `v6_unified` and returned valid predictions for all four segment mappings with sparse input (district, area, type and title). The API preserved missing optional fields rather than fabricating them.

Verified endpoints/behavior:

- `GET /health`: HTTP 200, healthy, `v6_unified`.
- `GET /model-status`: HTTP 200, four segments enabled.
- `POST /predict-price`: valid Room, Mini Apartment, Apartment and House predictions.
- Frontend build: PASS.
- Backend syntax: PASS.

The final CatBoost product report documents grouped validation metrics and limitations. No final holdout claim was made in this verification, no new promotion was performed in this continuation, and V6 rollback remains preserved.

The Phase 5 research scripts/results remain retained because they are referenced by the central report and provide reproducible evidence for Room/Mini decisions; no additional research artifact was deleted without a stronger dependency proof.

A bounded 5-seed × 3-fold experiment tested backfilling `bedrooms` and `bathrooms` only when explicit patterns such as `1PN`, `2PN`, `1WC` or `2WC` appeared in `raw_title`. Backfilled values carried explicit indicator features and no target/price/area inference was used.

Results:

| Segment | Baseline MAE | Backfill MAE | Baseline WAPE | Backfill WAPE | Decision |
|---|---:|---:|---:|---:|---|
| Room | 689,799 | 690,433 | 20.40% | 20.42% | REJECT |
| Mini Apartment | 861,155 | 865,638 | 17.60% | 17.69% | REJECT |

RMSE and R² also did not improve. Explicit title backfill is not retained in training or inference. Missing values remain NaN unless provided through the validated request/source schema.

Evidence: `ml/research/phase5/title_backfill/`.

A research-only Room/Mini bundle was packaged without changing production:

- Bundle: `models/candidates/v6_room_mini_research/`.
- Room: existing CatBoost production artifact copied for comparison.
- Mini: `cat_d6_missing_layout_research` with missing indicators and title-derived compact layout research feature.
- Contract: `v6_foundation_3`.
- Builder: `v6_builder_v3_1`.
- Final holdout: not used.

Research runtime overlay smoke test:

- Room prediction: PASS.
- Mini prediction: PASS.
- Mini metadata: `RESEARCH_READY`.
- Production default: unchanged; only Room and Apartment are enabled in `models/v6_production/v6_manifest.json`.

Frontend readiness:

- Missing optional inputs are omitted rather than silently assigned district/area/floor/occupant/binary defaults.
- NOT_READY handling remains explicit.
- Heuristic price range wording remains explicit.
- Frontend build: PASS.
- Backend syntax: PASS.

No Mini promotion, production artifact replacement, contract change or final-test execution occurred. Gate 3 remains blocked.

A research-only Room/Mini bundle was packaged without changing the production manifest:

- Room: existing production CatBoost artifact copied into research bundle.
- Mini Apartment: `cat_d6_missing_layout_research`, using development-only training, missing indicators and title-derived layout with `unknown` fallback.
- Bundle: `models/candidates/v6_room_mini_research/`.
- Contract remains `v6_foundation_3`; builder remains `v6_builder_v3_1`.
- Final holdout was not used.
- Production manifest remains Room/Apartment enabled; Mini remains NOT_READY in production.

Runtime/API overlay smoke test passed on an isolated port:

- Room prediction returned valid price and V6 metadata.
- Mini research prediction returned `RESEARCH_READY` metadata.
- Production default path was not changed.

Frontend safety improvement:

- `client/src/components/ai/AiPriceSuggestionWidget.jsx` no longer silently assigns `Cầu Giấy`, area `25`, floor `2`, occupant defaults or binary zero values when inputs are missing; missing values are omitted from the request payload.
- Existing NOT_READY handling and heuristic price-range wording remain active.
- Frontend build passed.

No Mini promotion, production artifact replacement, contract change or final-test execution occurred.

A bounded development-only experiment evaluated missingness indicators for Room/Mini and a compact layout research feature for Mini. It reused `v6_foundation_3`, `v6_builder_v3_1`, the existing development partition and 5 seeds × 3 grouped folds.

- 75/75 evaluations completed.
- `final_holdout_used=false`.
- Trusted dataset hash unchanged.
- Room missing indicators: no improvement; rejected.
- Mini missing indicators alone: no improvement; rejected.
- Mini missing indicators + title-derived compact layout: MAE `861,155 → 855,264`, WAPE `17.60% → 17.48%`, RMSE and R² also improved on development folds.
- Layout coverage remains limited; feature is inferred from title and remains research-only.

Decision: **IMPROVED_RESEARCH_ONLY for Mini, no promotion, no contract change, no production change.**

Evidence: `ml/research/phase5/missingness_experiment/` and the updated `PHASE5_MINI_APARTMENT_REPORT.md`.

Current scope is Room and Mini Apartment only. Zalo-derived data remains excluded from all training and benchmarking because sanitized local outputs are too small after deduplication and the original HTML parser execution is policy-restricted.

### Room

- Production CatBoost remains `cb_d5_lr05_i300_l2_12`.
- Phase 3 candidate `d4_i500_l10` improved development MAE modestly but remains research-only.
- Existing geographic `g3_center_economic` evidence is research-only and depends on representative centroid signals; no production contract change was made.
- No final-test result is available because Gate 3 execution was blocked by local safety policy.

### Mini Apartment

- Phase 5.0: 75/75 development evaluations completed.
- `cat_d6` was best by mean MAE (`861,155 VND`) but the paired gain versus `cat_d5` was only `0.19%`, with fold dependence; status remains `NO_CLEAR_WINNER / NOT_READY`.
- Layout prototype allowed `studio`, `1N1K`, `2N1K`, `3N1K` and compact loft labels separately from property type.
- Layout known coverage was only `26.1%` on development rows.
- Layout prototype improved MAE approximately `861,155 → 859,044 VND` and WAPE `17.60% → 17.56%`, but is `IMPROVED_RESEARCH_ONLY`, not production-ready.
- No Mini model was promoted or added to the production manifest.

### Final validation and deployment boundary

- Gate 3 final_test remains **BLOCKED**; no final holdout was read.
- No production manifest, contract, builder, runtime, API or registry change was made for Room/Mini optimization.
- No Room/Mini model is declared production-ready beyond the existing Room production model.
