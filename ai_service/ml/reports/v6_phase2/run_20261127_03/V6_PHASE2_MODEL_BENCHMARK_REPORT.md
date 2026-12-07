# V6 Phase 2 Model Benchmark Report

This is the isolated final report for benchmark run `run_20261127_03`.

See the repository-level summary at:

- [V6_PHASE2_BENCHMARK_REPORT.md](../../V6_PHASE2_BENCHMARK_REPORT.md)

## Final decision

- Room: **CatBoost** selected by development-only grouped CV.
- Mini Apartment/G1: **NO CLEAR WINNER**; top development-CV MAE values were within 1%.
- Apartment: **Ridge** selected by development-only grouped CV.
- House: **NO CLEAR WINNER**; top development-CV MAE values were within 1% and all algorithms showed material underprediction bias.

## Evidence

- 3,227 trusted rows; exact expected segment counts.
- v6_foundation_3 contract and all approved fingerprints matched.
- 120 fold-level trial records across five algorithms, two controlled configurations, four segments, and three grouped folds.
- 300 subgroup records with minimum subgroup size 20.
- Outer development/final-test group disjointness passed for every segment.
- Final test was not used for tuning or selection.
- 63/63 protected paths remained unchanged from the Phase 2 start snapshot.
- Only Room CatBoost and Apartment Ridge received candidate artifacts; both are marked research-only and not production-ready.

## Explicit limitations

- Multi-seed stability was not run; one reproducible seed was used.
- No temporal validation claim is made.
- Historical V5.5 comparison is non-comparable and not claimed.
- No deployment, promotion, API integration, routing change, calibration, clipping, or Phase 3 work occurred.
