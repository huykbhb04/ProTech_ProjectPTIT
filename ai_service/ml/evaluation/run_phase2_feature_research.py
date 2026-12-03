"""Phase 2 feature inventory, importance and ablation research only.

No production contracts, datasets, artifacts or holdout rows are modified.
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
from catboost import CatBoostRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import GroupKFold

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
from ml.features.v6_builder_v3_1 import V6FeatureBuilderV31
from ml.features.v6_contract import V6_FOUNDATION_CONTRACT
from ml.features.v6_group_oof import GroupOOFConfig, build_group_keys

DATASET = ROOT / 'data/processed/clean_dataset_v6_trusted.csv'
MANIFEST = ROOT / 'ml/reports/v6_phase2/run_20261127_03/V6_PHASE2_SPLIT_MANIFEST.json'
OUT_DIR = ROOT / 'ml/research/phase2'
SEED = 20261126
SEGMENTS = {'room':'Phòng trọ','mini_apartment_g1':'Căn hộ mini','apartment':'Căn hộ chung cư','house':'Nhà nguyên căn'}
CATBOOST_CONFIG = {
    'room': {'depth':5,'iterations':300,'l2_leaf_reg':12,'learning_rate':0.05},
    'mini_apartment_g1': {'depth':7,'iterations':320,'l2_leaf_reg':10,'learning_rate':0.035},
    'apartment': {'depth':6,'iterations':220,'l2_leaf_reg':6,'learning_rate':0.05},
    'house': {'depth':6,'iterations':220,'l2_leaf_reg':6,'learning_rate':0.05},
}


def metric(y,p):
    y=np.asarray(y,float); p=np.asarray(p,float); e=p-y; ae=np.abs(e); rel=ae/np.where(y!=0,np.abs(y),np.nan)
    return {'mae_vnd':float(mean_absolute_error(y,p)),'rmse_vnd':float(np.sqrt(mean_squared_error(y,p))),'r2':float(r2_score(y,p)) if np.unique(y).size>1 else None,'wape_pct':float(ae.sum()/np.abs(y).sum()*100),'bias_vnd':float(e.mean()),'underpred_pct':float((e<0).mean()*100),'within_20pct':float((rel<=.2).mean()*100)}


def prepare(frame, cat, num):
    out=frame[cat+num].copy()
    for c in cat: out[c]=out[c].fillna('unknown').astype(str)
    for c in num: out[c]=pd.to_numeric(out[c],errors='coerce')
    return out


def add_interactions(frame, profile):
    out=frame.copy()
    def n(c): return pd.to_numeric(out.get(c,pd.Series(np.nan,index=out.index)),errors='coerce')
    out['area_x_bedrooms']=n('area_m2')*n('bedrooms')
    out['area_x_bathrooms']=n('area_m2')*n('bathrooms')
    out['floor_ratio']=n('floor')/n('total_floors').replace(0,np.nan)
    out['district_x_property_type']=out.get('district',pd.Series('unknown',index=out.index)).astype(str)+'||'+out.get('property_type',pd.Series('unknown',index=out.index)).astype(str)
    out['furniture_x_property_type']=out.get('furniture_level',pd.Series('unknown',index=out.index)).astype(str)+'||'+out.get('property_type',pd.Series('unknown',index=out.index)).astype(str)
    return out


def main():
    df=pd.read_csv(DATASET,low_memory=False); manifest=json.loads(MANIFEST.read_text(encoding='utf-8'))
    OUT_DIR.mkdir(parents=True,exist_ok=True)
    inventory=[]; results=[]; importances=[]
    for profile_id,label in SEGMENTS.items():
        profile=V6_FOUNDATION_CONTRACT.profile(profile_id)
        segment=df.loc[df.property_type.astype(str).eq(label)].copy().reset_index(drop=True)
        assignment=manifest['segments'][profile_id]['assignments']; dev_ids=[x['row_id'] for x in assignment if x['partition']=='development']
        dev=df.loc[dev_ids].copy().reset_index(drop=True); y=dev.price_vnd.to_numpy(float); groups=build_group_keys(dev).to_numpy(object)
        base_cat=list(profile.categorical_features); base_num=list(profile.numerical_features)+list(profile.target_derived_features)
        groups_map={'property':{'area_m2','bedrooms','bathrooms','floor','total_floors'},'geographic':{'district','ward_verified'},'amenities':{'has_ac','has_water_heater','has_parking','has_wifi','has_elevator','has_balcony','has_private_bathroom','has_fingerprint','has_loft','free_hours','has_washing_machine','has_fridge'},'furniture':{'furniture_level','alley_type'},'derived':{'amenity_score','area_per_bedroom','log_area'},'target_derived':set(profile.target_derived_features)}
        for name in profile.ordered_features:
            inventory.append({'segment':profile_id,'feature':name,'dtype':next(s.dtype for s in profile.feature_specs if s.name==name),'role':'categorical' if name in profile.categorical_features else ('target_derived' if name in profile.target_derived_features else ('derived' if name in profile.derived_features else 'numeric')),'missing_rate':float(segment[name].isna().mean()) if name in segment else None,'unique_count':int(segment[name].nunique(dropna=True)) if name in segment else 0,'inference_available':True,'contract_status':'declared'})
        fold_cache=[]; cfg=GroupOOFConfig(group_cols=('property_type','district'),n_splits=5,smoothing=8.0,seed=SEED,min_train_groups=5)
        for fold,(tr,va) in enumerate(GroupKFold(3).split(dev,y,groups)):
            builder=V6FeatureBuilderV31(profile_id=profile_id,oof_config=cfg); trb=builder.fit_transform_oof(dev.iloc[tr],y[tr],groups[tr]); vab=builder.transform(dev.iloc[va]); fold_cache.append((trb.frame,vab.frame,y[tr],y[va]))
        variants=[('baseline',set())]+[(f'drop_{g}',{g}) for g in groups_map]
        for variant,drops in variants:
            fold_metrics=[]
            for fold,(trf,vaf,ytr,yva) in enumerate(fold_cache):
                cat=[c for c in base_cat if not any(c in groups_map[g] for g in drops)]; num=[c for c in base_num if not any(c in groups_map[g] for g in drops)]
                model=CatBoostRegressor(**CATBOOST_CONFIG[profile_id],loss_function='RMSE',random_seed=SEED,verbose=False,allow_writing_files=False,cat_features=cat,thread_count=-1)
                tx=prepare(trf,cat,num); vx=prepare(vaf,cat,num); t0=time.perf_counter(); model.fit(tx,np.log1p(ytr)); pred=np.expm1(model.predict(vx)); rec={'segment':profile_id,'variant':variant,'fold':fold,'feature_count':len(cat)+len(num),**metric(yva,pred),'train_seconds':time.perf_counter()-t0}; fold_metrics.append(rec); results.append(rec)
                if variant=='baseline':
                    vals=model.get_feature_importance(type='PredictionValuesChange'); names=cat+num
                    for name,val in zip(names,vals): importances.append({'segment':profile_id,'fold':fold,'feature':name,'importance':float(val)})
        # interaction candidate evaluated only as one bounded addition group
        int_rows=[]
        for fold,(trf,vaf,ytr,yva) in enumerate(fold_cache):
            tr_i=add_interactions(trf,profile); va_i=add_interactions(vaf,profile); int_cat=base_cat+['district_x_property_type','furniture_x_property_type']; int_num=base_num+['area_x_bedrooms','area_x_bathrooms','floor_ratio']
            model=CatBoostRegressor(**CATBOOST_CONFIG[profile_id],loss_function='RMSE',random_seed=SEED,verbose=False,allow_writing_files=False,cat_features=int_cat,thread_count=-1); tx=prepare(tr_i,int_cat,int_num); vx=prepare(va_i,int_cat,int_num); model.fit(tx,np.log1p(ytr)); pred=np.expm1(model.predict(vx)); rec={'segment':profile_id,'variant':'add_bounded_interactions','fold':fold,'feature_count':len(int_cat)+len(int_num),**metric(yva,pred)}; int_rows.append(rec); results.append(rec)
    pd.DataFrame(inventory).to_json(OUT_DIR/'feature_inventory.json',orient='records',force_ascii=False,indent=2)
    pd.DataFrame(results).to_csv(OUT_DIR/'feature_ablation_results.csv',index=False)
    pd.DataFrame(importances).to_csv(OUT_DIR/'feature_importance_prediction_values_change.csv',index=False)
    summary=pd.DataFrame(results).groupby(['segment','variant']).agg({c:['mean','std'] for c in ['mae_vnd','rmse_vnd','r2','wape_pct','bias_vnd','underpred_pct','within_20pct']}).reset_index()
    summary.to_csv(OUT_DIR/'feature_set_comparison.csv',index=False)
    metadata={'dataset_sha256':'dab50488d8ecee71278c2bc045b833a7b07e06f8dbb7463bf0dc54b1a9146903','contract_version':V6_FOUNDATION_CONTRACT.version,'builder_version':'v6_builder_v3_1','seed':SEED,'final_holdout_used':False,'catboost_config':CATBOOST_CONFIG,'split_manifest':str(MANIFEST),'groups':list(groups_map)}
    (OUT_DIR/'experiment_metadata.json').write_text(json.dumps(metadata,ensure_ascii=False,indent=2),encoding='utf-8')
    print('phase2_feature_research=PASS',len(results),'fold_records')

if __name__=='__main__': main()
