# Phase 3 — CatBoost Hyperparameter Optimization Report

Date: 2026-12-02  
Status: **PASS_WITH_LIMITATIONS — RESEARCH ONLY, NO PROMOTION**

## A. Baseline reproduction

- Dataset: `data/processed/clean_dataset_v6_trusted.csv`.
- Dataset SHA256: `DAB50488D8ECEE71278C2BC045B833A7B07E06F8DBB7463BF0DC54B1A9146903`.
- Contract: `v6_foundation_3`.
- Builder: `v6_builder_v3_1`.
- Development split: existing Phase 2 manifest.
- Inner folds: same three grouped folds per segment.
- Final holdout: **not used**.
- Target: `log1p(price_vnd)` with `expm1` inverse.
- CatBoost loss: RMSE.
- Search seed: `20261126`.
- Hyperparameters were not tuned for Ridge, XGBoost, LightGBM or TabPFN.

Room baseline was reproduced with the approved CatBoost configuration:

```text
depth=5
iterations=300
learning_rate=0.05
l2_leaf_reg=12
```

Mini Apartment/G1 and House were evaluated as research-only CatBoost baselines. Apartment CatBoost was evaluated as a research comparator; approved production reference remains Ridge alpha=10.

## B. Experiment configuration

A bounded coarse search was run independently per segment. Each segment used three candidates in addition to its fixed baseline.

The search varied only:

- Depth.
- Iterations.
- Learning rate.
- L2 regularization.

No Cartesian product, early stopping, final-holdout selection, feature selection, threshold selection or model promotion was performed.

Research artifacts:

- `ml/research/phase3/baseline_reproduction.json`
- `ml/research/phase3/fold_metrics.csv`
- `ml/research/phase3/segment_comparison.csv`
- `ml/research/phase3/selected_candidates.json`

## C. Results by segment

### Room

| Configuration | MAE | RMSE | WAPE | Bias | MAE std |
|---|---:|---:|---:|---:|---:|
| Baseline | 692,810 | 918,494 | 20.49% | -136,895 | 21,684 |
| `d4_i500_l10` | **686,832** | **910,002** | **20.32%** | **-122,814** | **17,711** |
| `d6_i500_l12` | 691,697 | 913,388 | 20.46% | -129,200 | 19,860 |
| `d5_i800_l15` | 694,344 | 918,628 | 20.54% | -121,242 | 20,697 |

Decision: **IMPROVED_RESEARCH_ONLY**.

`d4_i500_l10` improves MAE, RMSE, WAPE and bias across the fixed development folds with lower MAE variability. It remains a research candidate; no production artifact or manifest was changed.

### Mini Apartment/G1

| Configuration | MAE | RMSE | WAPE | Bias | MAE std |
|---|---:|---:|---:|---:|---:|
| Baseline | 870,547 | 1,354,478 | 17.79% | -163,505 | 73,576 |
| `d5_i500_l12` | 869,805 | 1,351,429 | 17.78% | -143,396 | 94,103 |
| `d6_i800_l10` | **865,873** | **1,345,741** | **17.70%** | **-139,013** | 85,649 |
| `d7_i500_l15` | 874,208 | 1,356,048 | 17.86% | -157,521 | 70,554 |

Decision: **NO_SIGNIFICANT_IMPROVEMENT**.

The small mean MAE gain is accompanied by lower ±20% accuracy and higher training cost. Mini Apartment/G1 remains `NO_CLEAR_WINNER` and `NOT_READY`.

### Apartment

The approved production reference is Ridge alpha=10 with conditional smearing. CatBoost was evaluated only as a research comparator.

| Configuration | MAE | RMSE | WAPE | Bias | MAE std |
|---|---:|---:|---:|---:|---:|
| CatBoost baseline | 2,221,220 | 3,752,064 | 25.01% | -583,795 | 82,577 |
| `d5_i400_l8` | 2,232,401 | 3,782,888 | 25.13% | -596,784 | 93,844 |
| `d6_i500_l10` | 2,223,166 | 3,773,570 | 25.03% | -643,835 | 103,584 |
| `d7_i400_l12` | 2,246,912 | 3,859,115 | 25.30% | -669,347 | 72,323 |
| Approved Ridge reference | approximately 2.115M | — | 23.88% | -6,944 | — |

Decision: **NO_SIGNIFICANT_IMPROVEMENT**.

CatBoost did not beat the approved Ridge reference. No CatBoost replacement is recommended. The high-price tail limitation remains.

### House

| Configuration | MAE | RMSE | WAPE | Bias | MAE std |
|---|---:|---:|---:|---:|---:|
| Baseline | 4,561,138 | 9,229,033 | 43.18% | -2,069,223 | 252,083 |
| `d4_i400_l12` | 4,554,791 | 9,135,799 | 43.12% | -2,098,769 | 235,164 |
| `d5_i500_l15` | **4,526,739** | **9,170,996** | **42.85%** | -2,144,491 | 274,483 |
| `d6_i500_l15` | 4,560,570 | 9,210,233 | 43.18% | -2,119,314 | 270,501 |

Decision: **NO_SIGNIFICANT_IMPROVEMENT**.

The small MAE/WAPE gain is offset by worse bias and no sufficiently strong stability evidence. House remains `NOT_READY`; no candidate artifact was created.

## D. Fold stability and residuals

- All candidates used the same grouped development folds.
- No final-test target or row was used.
- Room `d4_i500_l10` had the clearest stable improvement.
- Mini Apartment/G1 fold variance remained high relative to the small gain.
- Apartment CatBoost remained inferior to Ridge reference.
- House remained high-error and strongly underpredicting.
- No candidate was evaluated on final holdout.

The phase did not create a separate residual file because fold-level metrics contain the required residual summary fields: bias, underprediction rate and accuracy bands.

## E. Leakage and protection checks

- Target-derived features continued through `V6FeatureBuilderV31` group-aware OOF.
- Feature contract was not changed.
- Trusted dataset was not changed.
- Final holdout was not used.
- Production manifest/artifacts were not changed.
- V5.5/V5.4 rollback artifacts were not changed.
- No model was promoted.

## F. Recommended configuration

| Segment | Recommendation | Status |
|---|---|---|
| Room | Keep existing production model; retain `d4_i500_l10` as research candidate for future confirmation | `IMPROVED_RESEARCH_ONLY` |
| Mini Apartment/G1 | Keep research baseline; no winner | `NO_SIGNIFICANT_IMPROVEMENT` |
| Apartment | Keep Ridge alpha=10 + conditional smearing | `NO_SIGNIFICANT_IMPROVEMENT` |
| House | Keep research baseline; no promotion | `NO_SIGNIFICANT_IMPROVEMENT` |

No production manifest, artifact, registry or runtime update is recommended from this phase alone.

## G. Limitations

1. Search was bounded and intentionally not exhaustive.
2. Final holdout was protected and not used.
3. Apartment comparison is against Ridge reference, not CatBoost baseline alone.
4. Mini Apartment/G1 and House remain data-limited.
5. No new feature engineering was introduced in Phase 3.
6. No TabPFN or alternative algorithm rerun was performed.
7. No production candidate artifact was generated.

## H. Phase status

**PASS_WITH_LIMITATIONS**

Phase 3 optimization is complete. Room has a promising research-only configuration, but no candidate is promoted. Phase 4 has not started.
