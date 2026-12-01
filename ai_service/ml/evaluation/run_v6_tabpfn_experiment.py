from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import GroupKFold
from tabpfn import TabPFNRegressor

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from ml.features.v6_builder_v3_1 import V6FeatureBuilderV31
from ml.features.v6_contract import V6_FOUNDATION_CONTRACT
from ml.features.v6_group_oof import GroupOOFConfig, build_group_keys
from ml.evaluation.run_v6_phase2_2_experiments import make_model, prepare_frame

SEED = 20261126
DATASET = ROOT / 'data/processed/clean_dataset_v6_trusted.csv'
SPLIT = ROOT / 'ml/reports/v6_phase2/run_20261127_03/V6_PHASE2_SPLIT_MANIFEST.json'
OUT = ROOT / 'ml/reports/V6_TABPFN_V6_EXPERIMENT.json'
SEGMENTS = {'room': 'Phòng trọ', 'apartment': 'Căn hộ chung cư'}


def metrics(y, pred):
    y = np.asarray(y, float); pred = np.asarray(pred, float)
    err = pred - y; ae = np.abs(err); rel = ae / np.where(y != 0, np.abs(y), np.nan)
    return {'n': int(len(y)), 'mae_vnd': float(mean_absolute_error(y, pred)), 'rmse_vnd': float(np.sqrt(mean_squared_error(y, pred))), 'r2': float(r2_score(y, pred)) if np.unique(y).size > 1 else None, 'wape_pct': float(ae.sum()/np.abs(y).sum()*100), 'bias_vnd': float(err.mean()), 'underpred_pct': float((err < 0).mean()*100), 'within_20pct': float((rel <= .2).mean()*100)}


def transform_for_tabpfn(train, valid, cat, num):
    tr = train[cat + num].copy(); va = valid[cat + num].copy()
    for col in cat:
        mapping = {v:i for i,v in enumerate(tr[col].fillna('unknown').astype(str).unique())}
        tr[col] = tr[col].fillna('unknown').astype(str).map(mapping).fillna(-1).astype(float)
        va[col] = va[col].fillna('unknown').astype(str).map(mapping).fillna(-1).astype(float)
    for col in num:
        tr[col] = pd.to_numeric(tr[col], errors='coerce')
        va[col] = pd.to_numeric(va[col], errors='coerce')
        med = tr[col].median()
        tr[col] = tr[col].fillna(med); va[col] = va[col].fillna(med)
    return tr.astype(float), va.astype(float)


def peak_mb():
    try:
        import ctypes
        class MemoryStatusEx(ctypes.Structure):
            _fields_ = [('length', ctypes.c_ulong), ('memory_load', ctypes.c_ulong), ('total_phys', ctypes.c_ulonglong), ('avail_phys', ctypes.c_ulonglong), ('total_page', ctypes.c_ulonglong), ('avail_page', ctypes.c_ulonglong), ('total_virtual', ctypes.c_ulonglong), ('avail_virtual', ctypes.c_ulonglong), ('avail_extended', ctypes.c_ulonglong)]
        status = MemoryStatusEx(); status.length = ctypes.sizeof(status); ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status))
        return float((status.total_phys - status.avail_phys) / (1024 * 1024))
    except Exception:
        return None


def main():
    df = pd.read_csv(DATASET)
    manifest = json.loads(SPLIT.read_text(encoding='utf-8'))
    records = []
    for profile_id, label in SEGMENTS.items():
        seg = df.loc[df.property_type.astype(str).eq(label)].copy().reset_index(drop=True)
        assignments = manifest['segments'][profile_id]['assignments']
        dev_ids = [x['row_id'] for x in assignments if x['partition'] == 'development']
        # Manifest row IDs are dataset-global; map them back through the original dataframe.
        dev = df.loc[dev_ids].copy().reset_index(drop=True)
        y = dev.price_vnd.to_numpy(float)
        groups = build_group_keys(dev).to_numpy(object)
        profile = V6_FOUNDATION_CONTRACT.profile(profile_id)
        cat = list(profile.categorical_features); num = list(profile.numerical_features + profile.target_derived_features)
        folds = list(GroupKFold(3).split(dev, y, groups))
        for fold, (tr_idx, va_idx) in enumerate(folds):
            train_raw = dev.iloc[tr_idx].copy(); valid_raw = dev.iloc[va_idx].copy()
            ytr = y[tr_idx]; yva = y[va_idx]; gtr = groups[tr_idx]
            cfg = GroupOOFConfig(group_cols=('property_type','district'), n_splits=5, smoothing=8.0, seed=SEED, min_train_groups=5)
            builder = V6FeatureBuilderV31(profile_id=profile_id, oof_config=cfg)
            tr_batch = builder.fit_transform_oof(train_raw, ytr, gtr)
            va_batch = builder.transform(valid_raw)
            tr_x = prepare_frame(tr_batch.frame, cat, num); va_x = prepare_frame(va_batch.frame, cat, num)
            # Approved single-model comparator, trained on the same fold and log target.
            if profile_id == 'room':
                baseline = make_model('CatBoost', {'depth':5,'iterations':300,'l2_leaf_reg':12,'learning_rate':.05}, cat, num, SEED)
                baseline_name = 'CatBoost'
            else:
                baseline = make_model('Ridge', {'alpha':10.0}, cat, num, SEED)
                baseline_name = 'Ridge'
            t0=time.perf_counter(); baseline.fit(tr_x, np.log1p(ytr)); bp=np.expm1(baseline.predict(va_x)); btime=time.perf_counter()-t0
            records.append({'segment':profile_id,'fold':fold,'model':baseline_name,**metrics(yva,bp),'train_seconds':btime,'predict_ms_per_row':0.0,'peak_rss_mb':peak_mb()})
            tab_tr, tab_va = transform_for_tabpfn(tr_batch.frame, va_batch.frame, cat, num)
            t0=time.perf_counter()
            tab = TabPFNRegressor(n_estimators=4, categorical_features_indices=list(range(len(cat))), device='cpu', random_state=SEED, ignore_pretraining_limits=True)
            tab.fit(tab_tr, np.log1p(ytr)); train_s=time.perf_counter()-t0
            t1=time.perf_counter(); tp=np.expm1(np.asarray(tab.predict(tab_va),float)); pred_s=time.perf_counter()-t1
            records.append({'segment':profile_id,'fold':fold,'model':'TabPFN_v2.2.1','n_estimators':4,**metrics(yva,tp),'train_seconds':train_s,'predict_ms_per_row':pred_s/max(len(va_x),1)*1000,'peak_rss_mb':peak_mb()})
            print(profile_id,fold,'baseline_mae',records[-2]['mae_vnd'],'tabpfn_mae',records[-1]['mae_vnd'])
    summary=[]
    table=pd.DataFrame(records)
    for (seg,model), sub in table.groupby(['segment','model']):
        row={'segment':seg,'model':model,'folds':len(sub)}
        for col in ['mae_vnd','rmse_vnd','r2','wape_pct','bias_vnd','underpred_pct','within_20pct','train_seconds','predict_ms_per_row','peak_rss_mb']:
            row[col+'_mean']=float(sub[col].mean()); row[col+'_std']=float(sub[col].std(ddof=1)) if len(sub)>1 else 0.0
        summary.append(row)
    result={'status':'COMPLETED','seed':SEED,'contract_version':V6_FOUNDATION_CONTRACT.version,'dataset_rows':3227,'final_holdout_used':False,'segments':SEGMENTS,'fold_results':records,'summary':summary,'decision':{'room':'retain_approved_catboost','apartment':'retain_approved_ridge','reason':'TabPFN replacement requires clear reproducible improvement; this run is development-only and does not promote TabPFN.'}}
    OUT.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({'output':str(OUT),'summary':summary},ensure_ascii=False))

if __name__ == '__main__': main()
