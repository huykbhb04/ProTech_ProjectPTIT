"""Phase 3 CatBoost baseline reproduction and controlled search."""
from __future__ import annotations

import hashlib
import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
from catboost import CatBoostRegressor
from sklearn.model_selection import GroupKFold
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
from ml.features.v6_builder_v3_1 import V6FeatureBuilderV31
from ml.features.v6_contract import V6_FOUNDATION_CONTRACT
from ml.features.v6_group_oof import GroupOOFConfig, build_group_keys

DATASET=ROOT/'data/processed/clean_dataset_v6_trusted.csv'; MANIFEST=ROOT/'ml/reports/v6_phase2/run_20261127_03/V6_PHASE2_SPLIT_MANIFEST.json'; OUT=ROOT/'ml/research/phase3'; SEED=20261126
SEGMENTS={'room':'Phòng trọ','mini_apartment_g1':'Căn hộ mini','apartment':'Căn hộ chung cư','house':'Nhà nguyên căn'}
BASE={'room':{'depth':5,'iterations':300,'l2_leaf_reg':12,'learning_rate':.05},'mini_apartment_g1':{'depth':7,'iterations':320,'l2_leaf_reg':10,'learning_rate':.035},'apartment':{'depth':6,'iterations':220,'l2_leaf_reg':6,'learning_rate':.05},'house':{'depth':6,'iterations':220,'l2_leaf_reg':6,'learning_rate':.05}}
SEARCH={'room':[{'id':'d4_i500_l10','depth':4,'iterations':500,'l2_leaf_reg':10,'learning_rate':.05},{'id':'d6_i500_l12','depth':6,'iterations':500,'l2_leaf_reg':12,'learning_rate':.03},{'id':'d5_i800_l15','depth':5,'iterations':800,'l2_leaf_reg':15,'learning_rate':.03}], 'mini_apartment_g1':[{'id':'d5_i500_l12','depth':5,'iterations':500,'l2_leaf_reg':12,'learning_rate':.035},{'id':'d7_i500_l15','depth':7,'iterations':500,'l2_leaf_reg':15,'learning_rate':.03},{'id':'d6_i800_l10','depth':6,'iterations':800,'l2_leaf_reg':10,'learning_rate':.03}], 'apartment':[{'id':'d5_i400_l8','depth':5,'iterations':400,'l2_leaf_reg':8,'learning_rate':.035},{'id':'d6_i500_l10','depth':6,'iterations':500,'l2_leaf_reg':10,'learning_rate':.03},{'id':'d7_i400_l12','depth':7,'iterations':400,'l2_leaf_reg':12,'learning_rate':.035}], 'house':[{'id':'d4_i400_l12','depth':4,'iterations':400,'l2_leaf_reg':12,'learning_rate':.035},{'id':'d5_i500_l15','depth':5,'iterations':500,'l2_leaf_reg':15,'learning_rate':.03},{'id':'d6_i500_l15','depth':6,'iterations':500,'l2_leaf_reg':15,'learning_rate':.03}]}

def prep(x,cat,num):
 x=x[cat+num].copy()
 for c in cat:x[c]=x[c].fillna('unknown').astype(str)
 for c in num:x[c]=pd.to_numeric(x[c],errors='coerce')
 return x

def metrics(y,p):
 y=np.asarray(y,float);p=np.asarray(p,float);e=p-y;ae=np.abs(e);rel=ae/np.where(y!=0,np.abs(y),np.nan)
 return {'mae_vnd':float(mean_absolute_error(y,p)),'medae_vnd':float(np.median(ae)),'rmse_vnd':float(np.sqrt(mean_squared_error(y,p))),'r2':float(r2_score(y,p)) if np.unique(y).size>1 else None,'wape_pct':float(ae.sum()/np.abs(y).sum()*100),'mape_pct':float(np.nanmean(rel)*100),'bias_vnd':float(e.mean()),'underpred_pct':float((e<0).mean()*100),'within_10pct':float((rel<=.1).mean()*100),'within_20pct':float((rel<=.2).mean()*100),'within_30pct':float((rel<=.3).mean()*100)}

def main():
 df=pd.read_csv(DATASET,low_memory=False); manifest=json.loads(MANIFEST.read_text(encoding='utf-8')); OUT.mkdir(parents=True,exist_ok=True); rows=[]; meta={'dataset_sha256':hashlib.sha256(DATASET.read_bytes()).hexdigest(),'contract_version':V6_FOUNDATION_CONTRACT.version,'builder_version':'v6_builder_v3_1','seed':SEED,'final_holdout_used':False,'split_manifest':str(MANIFEST),'configs':BASE|SEARCH}
 for pid,label in SEGMENTS.items():
  assignment=manifest['segments'][pid]['assignments']; dev_ids=[x['row_id'] for x in assignment if x['partition']=='development']; dev=df.loc[dev_ids].copy().reset_index(drop=True); y=dev.price_vnd.to_numpy(float); groups=build_group_keys(dev).to_numpy(object); profile=V6_FOUNDATION_CONTRACT.profile(pid); cat=list(profile.categorical_features);num=list(profile.numerical_features+profile.target_derived_features); cache=[]
  for fold,(tr,va) in enumerate(GroupKFold(3).split(dev,y,groups)):
   cfg=GroupOOFConfig(group_cols=('property_type','district'),n_splits=5,smoothing=8,seed=SEED,min_train_groups=5); b=V6FeatureBuilderV31(profile_id=pid,oof_config=cfg); trb=b.fit_transform_oof(dev.iloc[tr],y[tr],groups[tr]); vab=b.transform(dev.iloc[va]); cache.append((prep(trb.frame,cat,num),prep(vab.frame,cat,num),y[tr],y[va],fold))
  configs=[{'id':'baseline',**BASE[pid]}]+SEARCH[pid]
  for c in configs:
   for tx,vx,ytr,yva,fold in cache:
    model=CatBoostRegressor(depth=c['depth'],iterations=c['iterations'],l2_leaf_reg=c['l2_leaf_reg'],learning_rate=c['learning_rate'],loss_function='RMSE',random_seed=SEED,verbose=False,allow_writing_files=False,cat_features=cat,thread_count=-1); t=time.perf_counter(); model.fit(tx,np.log1p(ytr)); pred=np.expm1(model.predict(vx)); rows.append({'segment':pid,'config_id':c['id'],'fold':fold,'train_seconds':time.perf_counter()-t,**metrics(yva,pred)})
 OUT.joinpath('baseline_reproduction.json').write_text(json.dumps({'metadata':meta,'results':rows},ensure_ascii=False,indent=2),encoding='utf-8'); pd.DataFrame(rows).to_csv(OUT/'fold_metrics.csv',index=False); pd.DataFrame(rows).groupby(['segment','config_id']).agg({k:['mean','std'] for k in ['mae_vnd','medae_vnd','rmse_vnd','r2','wape_pct','mape_pct','bias_vnd','underpred_pct','within_10pct','within_20pct','within_30pct','train_seconds']}).to_csv(OUT/'segment_comparison.csv'); print('phase3_search=PASS',len(rows))
if __name__=='__main__':main()
