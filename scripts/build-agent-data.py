#!/usr/bin/env python3
"""Build the small, source-derived Ask Atlas dataset. Does not alter research exports."""
import csv, gzip, hashlib, json
from datetime import datetime, timezone
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
PUBLIC=ROOT/'public'
DATA=PUBLIC/'data'
OUT=DATA/'agent'
NAMES={
 'new-york':('New York City',['New York','NYC','纽约','紐約']),
 'los-angeles':('Los Angeles',['LA','洛杉矶','洛杉磯']),
 'chicago':('Chicago',['芝加哥']),
 'dallas-fort-worth':('Dallas–Fort Worth',['DFW','Dallas','Fort Worth','达拉斯','沃斯堡','達拉斯']),
 'houston':('Houston',['休斯顿','休士頓']),
 'atlanta':('Atlanta',['亚特兰大','亞特蘭大']),
 'washington':('Washington, DC',['Washington DC','Washington D.C.','DC','华盛顿','華盛頓']),
 'miami':('Miami',['迈阿密','邁阿密']),
 'philadelphia':('Philadelphia',['Philly','Phila','费城','費城']),
 'boston':('Boston',['波士顿','波士頓']),
 'san-francisco':('San Francisco',['SF','旧金山','舊金山','三藩市']),
 'detroit':('Detroit',['底特律']),
 'seattle':('Seattle',['西雅图','西雅圖']),
 'san-diego':('San Diego',['圣迭戈','聖地牙哥']),
 'denver':('Denver',['丹佛']),
 'orlando':('Orlando',['奥兰多','奧蘭多']),
}
def read(p): return json.loads(p.read_text())
def coords(g):
 if g['type']=='GeometryCollection':
  for x in g['geometries']: yield from coords(x)
 else:
  def walk(x):
   if len(x)>=2 and isinstance(x[0],(int,float)): yield x[:2]
   else:
    for y in x: yield from walk(y)
  yield from walk(g['coordinates'])
def bounds(g):
 a=list(coords(g))
 return [[round(min(x[0] for x in a),7),round(min(x[1] for x in a),7)],[round(max(x[0] for x in a),7),round(max(x[1] for x in a),7)]]
def number(x):
 return float(x) if x not in ('',None) else None
scores=read(DATA/'municipal_scores.json')
solar=read(DATA/'home-story/solar/story.json')
veg=read(DATA/'home-story/vegetation/story.json')
solar_by={c['city']:c for c in solar['city_measurements']}
city_rows=[]
for item in scores['cities']:
 city=item['city']; v=item['vegetation']; name,aliases=NAMES[city]
 research=read(DATA/city/'research.json') if (DATA/city/'research.json').exists() else None
 base='data/philadelphia/vegetation-2d' if city=='philadelphia' else research['components']['vegetation']['base']
 csvpath=PUBLIC/base/'districts.csv'
 csvrows=list(csv.DictReader(csvpath.open()))
 gp=PUBLIC/base/'districts-display.geojson.gz'
 geo=json.loads(gzip.decompress(gp.read_bytes())) if gp.exists() else read(PUBLIC/base/'districts-display.geojson')
 features={str(f['properties']['id']):f for f in geo['features']}
 districts=[]
 for row in csvrows:
  land=number(row.get('observed_land_m2') or row['land_m2'])
  tree=number(row.get('tree_m2'))
  low=number(row.get('low_vegetation_m2'))
  if tree is None: tree=land*float(row['model_tree_pct'])/100
  if low is None: low=land*float(row['model_low_vegetation_pct'])/100
  districts.append({'id':row['id'],'name':row['name'],'aliases':[x.strip() for x in row.get('places','').replace('·',',').split(',') if x.strip()],
   'municipality':row.get('municipality',name),'land_m2':land,'tree_m2':tree,'low_vegetation_m2':low,
   'green_cover_pct':float(row['model_vegetation_pct']),'tree_cover_pct':float(row['model_tree_pct']),
   'low_vegetation_pct':float(row['model_low_vegetation_pct']),'bounds':bounds(features[str(row['id'])]['geometry'])})
 s=solar_by.get(city)
 if not s: s=next((x for x in solar_by.values() if x['city'].lower().replace(' ','-').replace('–','-')==city),None)
 city_rows.append({'id':city,'name':name,'aliases':[name,city,*aliases],
  'imageryYear':str(v['imagery_year']),'populationPeriod':v['population_period'],
  'population':v['population'],'observedLand_m2':v['municipal_observed_land_m2'],
  'metrics':{k:v[k] for k in ['green_score','green_rank','green_cover_pct','tree_cover_pct','urban_green_cover_pct','green_m2_per_resident','green_m2','tree_m2']},
  'districts':districts,'sources':[{'label':f'{name} vegetation','href':base+'/districts.csv','year':str(v['imagery_year'])},{'label':'City scores','href':'data/municipal_scores.json'}],
  'solar':s,'solarStatus':'complete' if s else 'preliminary' if city in ['new-york','los-angeles','chicago'] else 'unavailable'})
assert len(city_rows)==16
assert sum(c['solarStatus']=='complete' for c in city_rows)==3, list(solar_by)
k={'version':1,'updatedAt':datetime.now(timezone.utc).isoformat(),'cohortSize':16,'cities':city_rows,
 'method':{'weights':{'green_cover_pct':.25,'tree_cover_pct':.25,'urban_green_cover_pct':.25,'green_m2_per_resident':.25},'incomeInScore':False,
  'percentile':'100 × (ascending average rank − 1) / 15','scope':'Municipal boundaries, with Dallas and Fort Worth combined'},
 'accuracy':veg['quality'],'solarImprovement':solar['dfw_test_comparison'],
 'sourceDigests':{'municipal_scores.json':hashlib.sha256((DATA/'municipal_scores.json').read_bytes()).hexdigest()}}
OUT.mkdir(parents=True,exist_ok=True)
(OUT/'knowledge.json').write_text(json.dumps(k,ensure_ascii=False,separators=(',',':'))+'\n')
print(json.dumps({'cities':len(city_rows),'districts':sum(len(c['districts']) for c in city_rows),'bytes':(OUT/'knowledge.json').stat().st_size,'solar_complete':[c['id'] for c in city_rows if c['solarStatus']=='complete']}))

