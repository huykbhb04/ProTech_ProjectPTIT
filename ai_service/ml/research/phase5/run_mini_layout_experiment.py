"""Research-only Mini Apartment layout feature experiment."""
from __future__ import annotations
import hashlib,json,sys,time,re
from pathlib import Path
import numpy as np,pandas as pd
from catboost import CatBoostRegressor
from sklearn.model_selection import GroupKFold
from sklearn.metrics import mean_absolute_error,mean_squared_error,r2_score
ROOT=Path(__file__).resolve().parents[3]
if str(ROOT) not in sys.path:sys.path.insert(0,str(ROOT))
from ml.features.v6_builder_v3_1 import V6FeatureBuilderV31
from ml.features.v6_contract import V6_FOUNDATION_CONTRACT
from ml.features.v6_group_oof import GroupOOFConfig,build_group_keys
DATA=ROOT/'data/processed/clean_dataset_v6_trusted.csv'; MANIFEST=ROOT/'ml/reports/v6_phase2/run_20261127_03/V6_PHASE2_SPLIT_MANIFEST.json'; OUT=ROOT/'ml/research/phase5/layout_experiment'; HASH='dab50488d8ecee71278c2bc045b833a7b07e06f8dbb7463bf0dc54b1a9146903'; SEEDS=(42,2025,2026,7777,20261126)
def layout(v):
 s=str(v or '').lower();
 if re.search(r'3\s*(pn|ngủ)|3n1k|3\s*n\s*1\s*k',s):return '3n1k'
 if re.search(r'2\s*(pn|ngủ)|2n1k|2\s*n\s*1\s*k',s):return '2n1k'
 if re.search(r'1\s*(pn|ngủ)|1n1k|1\s*n\s*1\s*k',s):return '1n1k'
 if re.search(r'studio|khép kín|khep kin',s):return 'studio_enclosed'
 if re.search(r'gác lửng|gác xép|gac lung|gac xep',s):return 'compact_loft'
 return 'unknown'
def prep(x,cat,num):
 o=x[cat+num].copy()
 for c in cat:o[c]=o[c].fillna('unknown').astype(str)
 for c in num:o[c]=pd.to_numeric(o[c],errors='coerce')
 return o
def metrics(y,p):
 e=p-y; ae=np.abs(e); rel=ae/np.where(y!=0,np.abs(y),np.nan); return {'mae_vnd':float(ae.mean()),'rmse_vnd':float(np.sqrt(np.mean(e**2))),'r2':float(r2_score(y,p)),'wape_pct':float(ae.sum()/np.abs(y).sum()*100),'bias_vnd':float(e.mean()),'underpred_pct':float((e<0).mean()*100),'within_20pct':float((rel<=.2).mean()*100)}
def main():
 assert hashlib.sha256(DATA.read_bytes()).hexdigest()==HASH; df=pd.read_csv(DATA,low_memory=False); m=json.loads(MANIFEST.read_text(encoding='utf-8')); a=m['segments']['mini_apartment_g1']['assignments']; ids=[x['row_id'] for x in a if x['partition']=='development']; d=df.loc[ids].copy().reset_index(drop=True); y=d.price_vnd.to_numpy(float); g=build_group_keys(d).to_numpy(object); p=V6_FOUNDATION_CONTRACT.profile('mini_apartment_g1'); basecat=list(p.categorical_features); num=list(p.numerical_features+p.target_derived_features); rows=[]; coverage=d.raw_title.fillna('').map(layout).value_counts().to_dict(); cfg=GroupOOFConfig(group_cols=('property_type','district'),n_splits=5,smoothing=8,seed=42,min_train_groups=5)
 for seed in SEEDS:
  for fold,(tr,va) in enumerate(GroupKFold(3).split(d,y,g)):
   b=V6FeatureBuilderV31(profile_id='mini_apartment_g1',oof_config=cfg);trb=b.fit_transform_oof(d.iloc[tr],y[tr],g[tr]);vab=b.transform(d.iloc[va]);
   for variant in ['baseline','layout']:
    cat=basecat if variant=='baseline' else basecat+['unit_layout_type_research']; trf=trb.frame.copy();vaf=vab.frame.copy()
    if variant=='layout':trf['unit_layout_type_research']=d.iloc[tr].raw_title.map(layout).values;vaf['unit_layout_type_research']=d.iloc[va].raw_title.map(layout).values
    model=CatBoostRegressor(depth=6,iterations=800,learning_rate=.03,l2_leaf_reg=10,loss_function='RMSE',random_seed=seed,verbose=False,allow_writing_files=False,cat_features=cat,thread_count=-1);t=time.perf_counter();model.fit(prep(trf,cat,num),np.log1p(y[tr]));pred=np.expm1(model.predict(prep(vaf,cat,num)));rows.append({'seed':seed,'fold':fold,'variant':variant,'train_seconds':time.perf_counter()-t,**metrics(y[va],pred)})
 OUT.mkdir(parents=True,exist_ok=True); result={'dataset_sha256':HASH,'contract_version':V6_FOUNDATION_CONTRACT.version,'builder_version':'v6_builder_v3_1','final_holdout_used':False,'coverage':coverage,'rows':rows};(OUT/'layout_experiment.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8');pd.DataFrame(rows).to_csv(OUT/'fold_results.csv',index=False);pd.DataFrame(rows).groupby('variant').agg({k:['mean','std'] for k in ['mae_vnd','rmse_vnd','r2','wape_pct','bias_vnd','underpred_pct','within_20pct','train_seconds']}).to_csv(OUT/'summary.csv');print(json.dumps({'coverage':coverage,'summary':pd.DataFrame(rows).groupby('variant').mae_vnd.mean().to_dict()},ensure_ascii=False))
if __name__=='__main__':main()
