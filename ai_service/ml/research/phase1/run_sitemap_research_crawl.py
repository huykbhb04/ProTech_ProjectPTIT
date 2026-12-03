"""Research-only sitemap crawler for V6 Room/Mini Apartment enrichment."""
from __future__ import annotations
import argparse, csv, hashlib, json, re, time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse
import pandas as pd
import requests
from bs4 import BeautifulSoup

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'data/research/phase1'
HEADERS={'User-Agent':'SmartPropTech-ResearchCrawler/1.0 (contact: project-owner)','Accept':'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8','Accept-Language':'vi-VN,vi;q=0.9'}
DISTRICTS=['Cầu Giấy','Đống Đa','Thanh Xuân','Nam Từ Liêm','Bắc Từ Liêm','Ba Đình','Hai Bà Trưng','Hoàng Mai','Hà Đông','Tây Hồ','Long Biên','Hoàn Kiếm','Gia Lâm','Hoài Đức','Thanh Trì','Đông Anh']
MISSING={'','unknown','chưa rõ','nan','none','null'}

def text(s): return re.sub(r'\s+',' ',s or '').strip()
def fold(s):
 import unicodedata
 return ''.join(c for c in unicodedata.normalize('NFKD',s.lower()) if not unicodedata.combining(c))
def get_num(pattern,s):
 m=re.search(pattern,s,re.I); return float(m.group(1).replace(',','.')) if m else None
def parse_price(s):
 s=fold(s).replace(',','.')
 m=re.search(r'(\d+(?:\.\d+)?)\s*(?:trieu|tr)\b',s)
 if m: v=int(float(m.group(1))*1_000_000); return v if 500_000<=v<=80_000_000 else None
 m=re.search(r'(\d+(?:\.\d+)?)\s*(?:nghin|ngan|k)\b',s)
 if m: v=int(float(m.group(1))*1000); return v if 500_000<=v<=80_000_000 else None
 m=re.search(r'\b(\d{6,8})\b',s.replace('.',''))
 if m: v=int(m.group(1)); return v if 500_000<=v<=80_000_000 else None
 return None
def parse_area(s):
 v=get_num(r'(\d+(?:[\.,]\d+)?)\s*m(?:2|²)',s)
 return round(v,1) if v and 8<=v<=350 else None
def district(s):
 f=fold(s)
 for d in DISTRICTS:
  if fold(d) in f:return d
 return None
def observed(text,patterns):
 return 'observed' if any(re.search(p,text,re.I) for p in patterns) else 'unknown'
def layout_info(s):
 f=fold(s); vals=[]
 if re.search(r'\bstudio\b|1 phong ngu|1pn|1n1k|1n 1k',f): vals.append('studio_or_1n1k')
 if re.search(r'2 phong ngu|2pn|2n1k|2n 1k',f): vals.append('2n1k')
 if re.search(r'duplex|gac xep|gac lung|mezzanine',f): vals.append('duplex_or_loft')
 if re.search(r'khép kín|khep kin|can ho khép kín|can ho khep kin',f): vals.append('enclosed_unit')
 return '|'.join(dict.fromkeys(vals)) or None
def classify_mini(s):
 f=fold(s); evidence=[]
 if re.search(r'chung cu mini|can ho mini|ccmn|toa nha cho thue|nhieu can|nhieu phong cho thue',f): evidence.append('mini_building_direct')
 if re.search(r'wc rieng|bep rieng|thang may|gui xe|can ho khep kin|studio|1n1k|2n1k',f): evidence.append('unit_structure')
 if re.search(r'phong tro|nha tro|o ghep|ktx|sleepbox|homestay',f): return 'room',evidence
 if len(evidence)>=2:return 'mini_apartment',evidence
 return 'uncertain',evidence
def load_known():
 urls=set(); ids=set()
 for p in [ROOT/'data/processed/clean_dataset_v6_trusted.csv']+list((ROOT/'data/research').rglob('*.csv')) if (ROOT/'data/research').exists() else [ROOT/'data/processed/clean_dataset_v6_trusted.csv']:
  try:
   d=pd.read_csv(p,low_memory=False)
   for c in ('source_url','url'):
    if c in d: urls.update(str(x).strip() for x in d[c].dropna() if str(x).strip() not in MISSING)
   if 'listing_id' in d: ids.update(str(x).strip() for x in d['listing_id'].dropna())
  except Exception: pass
 return urls,ids
def sitemap_urls(session,host,limit_months=2):
 root=session.get(f'https://{host}/sitemap.xml',timeout=20); root.raise_for_status(); soup=BeautifulSoup(root.text,'xml'); locs=[x.get_text(strip=True) for x in soup.find_all('loc')]
 monthly=[x for x in locs if 'sitemap-posts-' in x and re.search(r'20\d\d-\d\d',x)]
 monthly=sorted(monthly,reverse=True)[:limit_months]; urls=[]
 for sm in monthly:
  r=session.get(sm,timeout=30); r.raise_for_status(); urls.extend(x.get_text(strip=True) for x in BeautifulSoup(r.text,'xml').find_all('loc'))
 return urls,monthly
def parse_detail(session,url,source):
 r=session.get(url,timeout=20); r.raise_for_status(); soup=BeautifulSoup(r.text,'lxml'); raw=text(soup.get_text(' ',strip=True)); title='';
 og=soup.select_one('meta[property="og:title"]'); title=og.get('content','') if og else (soup.title.get_text(' ',strip=True) if soup.title else '')
 desc=''; md=soup.select_one('meta[name="description"]'); desc=md.get('content','') if md else ''
 combined=text(f'{title} {desc} {raw}')
 price=parse_price(combined); area=parse_area(combined); d=district(combined); cls,ev=classify_mini(combined)
 lid=(re.search(r'pr(\d+)\.html',url) or [None,None])[1]; listing_id=f'{source}_{lid}' if lid else hashlib.sha256(url.encode()).hexdigest()[:20]
 def flag(patterns): return 1 if any(re.search(p,combined,re.I) for p in patterns) else None
 rec={'source_name':source,'source_url':url,'listing_id':listing_id,'crawl_timestamp':datetime.now(timezone.utc).isoformat(),'raw_title':title[:300],'raw_description':desc[:2000],'raw_record_sha256':hashlib.sha256(r.content).hexdigest(),'parser_version':'phase1_sitemap_1','property_type':cls,'classification_evidence':'|'.join(ev),'district':d,'area_m2':area,'price_vnd':price,'unit_layout_type':layout_info(combined),'bedrooms':get_num(r'(\d+)\s*(?:phong ngu|pn)\b',combined),'bathrooms':get_num(r'(\d+)\s*(?:wc|phong tam|p. tam)\b',combined),'has_private_bathroom':flag([r'wc rieng',r've sinh rieng',r'khep kin']),'has_private_kitchen':flag([r'bep rieng','bep khép kín']), 'has_elevator':flag([r'thang may']), 'has_balcony':flag([r'ban cong']), 'has_parking':flag([r'gui xe','cho de xe','parking']), 'has_ac':flag([r'dieu hoa','may lanh']), 'has_water_heater':flag([r'nong lanh','binh nong lanh']), 'has_washing_machine':flag([r'may giat']), 'has_fridge':flag([r'tu lanh']), 'building_info_source':'unknown'}
 return rec
def main():
 ap=argparse.ArgumentParser(); ap.add_argument('--limit-mini',type=int,default=500); ap.add_argument('--limit-room',type=int,default=250); ap.add_argument('--sleep',type=float,default=1.2); args=ap.parse_args(); OUT.mkdir(parents=True,exist_ok=True); session=requests.Session();session.headers.update(HEADERS);known_urls,known_ids=load_known(); rows=[]; source_stats={}
 for source in ('phongtro123.com',):
  urls,sm=sitemap_urls(session,source,2); source_stats[source]={'sitemaps':sm,'sitemap_urls':len(urls),'fetched':0,'accepted':0}
  for url in urls:
   if len(rows)>=args.limit_mini+args.limit_room:break
   if url in known_urls or any(r['source_url']==url for r in rows):continue
   try:
    rec=parse_detail(session,url,source);source_stats[source]['fetched']+=1
    if rec['listing_id'] in known_ids:continue
    if rec['property_type'] not in ('mini_apartment','room'):continue
    if not rec['price_vnd'] or not rec['area_m2'] or not rec['district']:continue
    rows.append(rec);source_stats[source]['accepted']+=1
   except Exception as e: pass
   time.sleep(args.sleep)
  if len([x for x in rows if x['property_type']=='mini_apartment'])<args.limit_mini: break
 out=OUT/'crawl_batch_20261202.jsonl';
 with out.open('w',encoding='utf-8') as h:
  for r in rows:h.write(json.dumps(r,ensure_ascii=False)+'\n')
 meta={'source_stats':source_stats,'total_accepted':len(rows),'mini_accepted':sum(r['property_type']=='mini_apartment' for r in rows),'room_accepted':sum(r['property_type']=='room' for r in rows),'known_urls_count':len(known_urls),'known_ids_count':len(known_ids),'trusted_dataset_unchanged':True,'final_holdout_used':False}
 (OUT/'crawl_batch_20261202_meta.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps(meta,ensure_ascii=False))
if __name__=='__main__':main()
