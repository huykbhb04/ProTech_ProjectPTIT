from __future__ import annotations
import hashlib,json,sys,time
from pathlib import Path
import numpy as np,pandas as pd
from catboost import CatBoostRegressor
from sklearn.model_selection import GroupKFold
from sklearn.metrics import mean_absolute_error,mean_squared_error,median_absolute_error,r2_score
ROOT=Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:sys.path.insert(0,str(ROOT))
from ml.features.v6_builder_v3_1 import V6FeatureBuilderV31
from ml.features.v6_contract import V6_FOUNDATION_CONTRACT
from ml.features.v6_group_oof import GroupOOFConfig,build_group_keys
DATA=ROOT/'data/processed/clean_dataset_v6_trusted.csv'; MANIFEST=ROOT/'ml/reports/v6_phase2/run_20261127_03/V6_PHASE2_SPLIT_MANIFEST.json'; OUT=ROOT/'ml/research/gate3_final_validation.json'; HASH='dab50488d8ecee71278c2bc045b833a7b07e06f8dbb7463bf0dc54b1a9146903'; SEED=20261126
CONFIGS={'room':{'depth':5,'iterations':300,'l2_leaf_reg':12,'learning_rate':.05},'mini_apartment_g1':{'depth':6,'iterations':800,'l2_leaf_reg':10,'learning_rate':.03}}
LABELS={'room':'Phòng trọ','mini_apartment_g1':'Căn hộ mini'}
def prep(x,cat,num):
 x=x[cat+num].copy()
 for c in cat:x[c]=x[c].fillna('unknown').astype(str)
 for c in num:x[c]=pd.to_numeric(x[c],errors='coerce')
 return x
def metrics(y,p):
 y=np.asarray(y,float);p=np.asarray(p,float);e=p-y;ae=np.abs(e);rel=ae/np.where(y!=0,np.abs(y),np.nan)
 return {'n':len(y),'mae_vnd':float(mean_absolute_error(y,p)),'medae_vnd':float(median_absolute_error(y,p)),'rmse_vnd':float(np.sqrt(mean_squared_error(y,p))),'r2':float(r2_score(y,p)),'wape_pct':float(ae.sum()/np.abs(y).sum()*100),'mape_pct':float(np.nanmean(rel)*100),'bias_vnd':float(e.mean()),'underpred_pct':float((e<0).mean()*100),'within_10pct':float((rel<=.1).mean()*100),'within_20pct':float((rel<=.2).mean()*100),'within_30pct':float((rel<=.3).mean()*100),'actual_quantiles':{str(q):float(np.quantile(y,q)) for q in [.1,.5,.9]},'residual_quantiles':{str(q):float(np.quantile(e,q)) for q in [.1,.5,.9]}}
def main():
 if OUT.exists():raise FileExistsError('final validation output already exists; refusing second run')
 assert hashlib.sha256(DATA.read_bytes()).hexdigest()==HASH
 df=pd.read_csv(DATA,low_memory=False); manifest=json.loads(MANIFEST.read_text(encoding='utf-8')); results={}; preflight={'dataset_hash':HASH,'contract':V6_FOUNDATION_CONTRACT.version,'builder':'v6_builder_v3_1','final_holdout_used':False,'segments':{}}
 for pid,label in LABELS.items():
  a=manifest['segments'][pid]['assignments']; dev=[x['row_id'] for x in a if x['partition']=='development']; test=[x['row_id'] for x in a if x['partition']=='final_test'];
  d=df.loc[dev].copy().reset_index(drop=True); t=df.loc[test].copy().reset_index(drop=True); gd=build_group_keys(d).to_numpy(object); gt=build_group_keys(t).to_numpy(object); assert not(set(gd)&set(gt)); y=d.price_vnd.to_numpy(float); yt=t.price_vnd.to_numpy(float)
  profile=V6_FOUNDATION_CONTRACT.profile(pid); cat=list(profile.categorical_features);num=list(profile.numerical_features+profile.target_derived_features); cfg=GroupOOFConfig(group_cols=('property_type','district'),n_splits=5,smoothing=8,seed=SEED,min_train_groups=5); b=V6FeatureBuilderV31(profile_id=pid,oof_config=cfg); trb=b.fit_transform_oof(d,y,gd); tb=b.transform(t); model=CatBoostRegressor(**CONFIGS[pid],loss_function='RMSE',random_seed=SEED,verbose=False,allow_writing_files=False,cat_features=cat,thread_count=-1); model.fit(prep(trb.frame,cat,num),np.log1p(y)); pred=np.expm1(model.predict(prep(tb.frame,cat,num))); results[pid]={'dev_rows':len(d),'final_test_rows':len(t),'config':CONFIGS[pid],'metrics':metrics(yt,pred),'group_overlap':0,'status':'EVALUATED'}; preflight['segments'][pid]={'dev_rows':len(d),'final_test_rows':len(t),'dev_groups':len(set(gd)),'test_groups':len(set(gt)),'group_overlap':0,'feature_order':list(profile.ordered_features)}
 out={'status':'COMPLETED_ONCE','preflight':preflight,'results':results,'selection_locked':True,'final_holdout_used':False,'no_further_tuning':True}; OUT.write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8'); print(json.dumps(out,ensure_ascii=False))
if __name__=='__main__':main()
