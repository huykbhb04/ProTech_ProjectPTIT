




## 21. Room/Mini Research Overlay & Product Readiness (2026-12-03)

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
