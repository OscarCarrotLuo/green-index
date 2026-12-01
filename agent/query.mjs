// Ask Atlas: shared deterministic queries. Browser-safe; no network, filesystem or secrets.
const T=(lang,en,zh)=>lang==='zh'?zh:en;
const unique=a=>[...new Set(a)];
const nf=(n,d=1)=>Number(n).toLocaleString('en-US',{maximumFractionDigits:d});
const METRICS={
 green_score:['Green score','绿化得分','/100'],green_cover_pct:['Vegetation cover','植被覆盖率','%'],
 tree_cover_pct:['Tree canopy','树冠覆盖率','%'],urban_green_cover_pct:['Urban vegetation','城市化区域植被覆盖率','%'],
 green_m2_per_resident:['Green area per person','人均植被面积','m²/person'],
 green_area_km2:['Vegetation area','植被面积','km²'],low_vegetation_pct:['Grass and shrubs','草灌木覆盖率','%'],
 solar_cover_pct:['Roof PV coverage','屋顶光伏覆盖率','%'],pv_m2:['Mapped panel area','已标绘光伏面积','m²'],
 precision:['Precision','精确率','%'],recall:['Recall','召回率','%'],iou:['IoU','交并比','%']
};
export const PRESET_DEFINITIONS=[
 {id:'greenest-cities',category:'cities',question:{en:'Which city is greenest?',zh:'哪个城市最绿？'},query:{intent:'rank_cities',metric:'green_score'}},
 {id:'most-canopy',category:'cities',question:{en:'Which city has the most tree canopy?',zh:'哪个城市树冠覆盖率最高？'},query:{intent:'rank_cities',metric:'tree_cover_pct'}},
 {id:'green-per-person',category:'cities',question:{en:'Which city has the most greenery per person?',zh:'哪个城市人均绿化面积最多？'},query:{intent:'rank_cities',metric:'green_m2_per_resident'}},
 {id:'philly-greenest',category:'districts',question:{en:'Where is Philadelphia greenest?',zh:'费城哪里绿化最好？'},query:{intent:'rank_districts',cities:['philadelphia'],metric:'green_cover_pct'}},
 {id:'philly-north-south',category:'districts',question:{en:'Is North or South Philadelphia greener?',zh:'南费城和北费城哪里绿化更好？'},query:{intent:'north_south',cities:['philadelphia'],metric:'green_cover_pct'}},
 {id:'philly-nyc',category:'cities',question:{en:'Compare Philadelphia and New York.',zh:'比较费城和纽约的绿化。'},query:{intent:'compare_cities',cities:['philadelphia','new-york'],metric:'green_cover_pct'}},
 {id:'green-score',category:'method',question:{en:'How is the green score calculated?',zh:'绿化得分怎么算？'},query:{intent:'score_method'}},
 {id:'vegetation-accuracy',category:'method',question:{en:'How accurate is the vegetation model?',zh:'植被模型有多准确？'},query:{intent:'accuracy'}},
 {id:'solar-cities',category:'solar',question:{en:'Which cities have solar maps?',zh:'哪些城市有光伏地图？'},query:{intent:'solar_availability'}},
 {id:'solar-improvement',category:'solar',question:{en:'What improved the solar model?',zh:'光伏模型是怎么优化的？'},query:{intent:'solar_improvement'}},
 {id:'philly-summary',category:'districts',question:{en:'How green is Philadelphia?',zh:'费城整体绿化怎么样？'},query:{intent:'city_summary',cities:['philadelphia'],metric:'green_cover_pct'}},
 {id:'most-solar',category:'solar',question:{en:'Which mapped city has the highest solar roof coverage?',zh:'已有结果中哪个城市屋顶光伏覆盖率最高？'},query:{intent:'solar_ranking'}}
];
export const QUERY_INTENTS=['rank_cities','rank_districts','compare_cities','compare_districts','north_south','city_summary','district_summary','score_method','accuracy','solar_availability','solar_improvement','solar_summary','solar_ranking','help'];
export const QUERY_METRICS=Object.keys(METRICS).filter(k=>!['precision','recall','iou','pv_m2','solar_cover_pct'].includes(k));
const value=(row,key)=>key==='green_area_km2'?(row.green_m2??row.tree_m2+row.low_vegetation_m2)/1e6:row[key];
const field=(key,val,lang)=>({key,label:METRICS[key]?.[lang==='zh'?1:0]??key,value:val,unit:METRICS[key]?.[2]??''});
const formatted=(row,key,lang)=>{const n=value(row,key),m=METRICS[key];return nf(n,key==='solar_cover_pct'?3:1)+(m?.[2]==='%'?'%':m?.[2]==='/100'?'/100':m?.[2]==='m²/person'?T(lang,' m² per person',' 平方米/人'):m?.[2]==='km²'?' km²':'')};
const cityBy=(k,id)=>k.cities.find(c=>c.id===id);
function answer(lang,title,body,extra={}){
 return {version:1,title,answer:body,language:lang,rows:[],sources:[],actions:[],followUps:[],context:{},engine:'data',...extra};
}
const methodSource=(part,label)=>({label,href:'#/method/'+part});
const uniqueSources=s=>s.filter((x,i)=>s.findIndex(y=>y.href===x.href&&y.year===x.year)===i);
function metricFields(obj,metric,lang,level='city'){
 return unique([metric,'green_cover_pct','tree_cover_pct',...(level==='city'?['green_m2_per_resident']:[])])
  .filter(key=>METRICS[key]&&Number.isFinite(value(obj,key))).slice(0,3).map(key=>field(key,value(obj,key),lang));
}
function cityRow(c,metric,lang){return {id:c.id,label:c.name,city:c.id,metrics:metricFields(c.metrics,metric,lang)}}
function districtRow(c,d,metric,lang){return {id:d.id,label:d.name,city:c.id,metrics:metricFields(d,metric,lang,'district')}}
function joinedBounds(ds){
 const a=ds.map(d=>d.bounds).filter(Boolean);if(!a.length)return undefined;
 return [[Math.min(...a.map(b=>b[0][0])),Math.min(...a.map(b=>b[0][1]))],[Math.max(...a.map(b=>b[1][0])),Math.max(...a.map(b=>b[1][1]))]];
}
function mapAction(c,lang,metric='green_cover_pct',ds=[],label){
 const mappedMetric=metric==='tree_cover_pct'?'tree':'vegetation';
 const query=new URLSearchParams();if(ds.length)query.set('district',ds.map(d=>d.id).join(','));query.set('metric',mappedMetric);
 return {label:label??T(lang,'Open '+c.name+' map','查看 '+c.name+' 地图'),href:'#/city/'+c.id+'/vegetation?'+query,
  city:c.id,layer:'vegetation',metric:mappedMetric,districtIds:ds.map(d=>d.id),...(ds.length?{bounds:joinedBounds(ds)}:{})};
}
function follow(k,id,lang){const p=PRESET_DEFINITIONS.find(p=>p.id===id);return {label:p.question[lang],question:p.question[lang],presetId:id}}
function districtFollow(c,lang,metric='green_cover_pct'){return metric==='tree_cover_pct'?{label:T(lang,'Compare all vegetation','改看全部植被'),question:T(lang,'And if I compare total vegetation cover?','那如果比较全部植被覆盖率呢？')}:{label:T(lang,'Compare tree canopy','改看树冠覆盖'),question:T(lang,'And if I only compare tree canopy?','那如果只比较树冠呢？')}}
const rankMetric=(metric,fallback)=>QUERY_METRICS.includes(metric)?metric:fallback;
const cityMetrics=['green_score','green_cover_pct','tree_cover_pct','urban_green_cover_pct','green_m2_per_resident','green_area_km2'];
const districtMetrics=['green_cover_pct','tree_cover_pct','low_vegetation_pct','green_area_km2'];
function mismatch(k,lang,city){
 return answer(lang,T(lang,'Choose a district measure','选择一个区级指标'),T(lang,
  'District results provide vegetation cover, tree canopy and mapped green area. Per-person greenery and the composite score are available for whole cities.',
  '区级结果提供植被覆盖率、树冠覆盖率和植被面积。人均植被与综合得分目前按全市计算。'),
 {actions:city?[mapAction(city,lang)]:[],followUps:[follow(k,'philly-greenest',lang),follow(k,'green-per-person',lang)]});
}
function delta(a,b,key,lang){
 const d=Math.abs(value(a,key)-value(b,key));
 return nf(d,1)+(key.endsWith('_pct')?T(lang,' percentage points',' 个百分点'):key==='green_score'?T(lang,' points',' 分'):key==='green_m2_per_resident'?T(lang,' m² per person',' 平方米/人'):' km²');
}
function contextFor(q,city,metric,ds=[]){
 return {intent:q.intent,metric,...(city?{city:city.id}:{}),...(q.cities?.length?{cities:q.cities}:{}),...(ds.length?{districtIds:ds.map(d=>d.id)}:{})};
}
function help(k,lang){
 return answer(lang,T(lang,'Explore greenery and rooftop solar','查询城市绿化与屋顶光伏'),
 T(lang,'Ask about the 16 study areas, compare districts, or explore the vegetation and solar methods. Choose a question to begin.','可以查询 16 个研究区域，比较城市或规划区的绿化，也可以了解植被和光伏方法。选一个问题开始。'),
 {followUps:['greenest-cities','philly-greenest','philly-north-south','solar-cities'].map(id=>follow(k,id,lang)),
 actions:[{label:T(lang,'Browse cities','浏览城市'),href:'#/data'}]});
}
function findDistricts(c,names){
 if(!c)return [];
 const found=names.map(n=>c.districts.find(d=>norm(d.id)===norm(n)||norm(d.name)===norm(n)||d.aliases?.some(a=>norm(a)===norm(n)))).filter(Boolean);
 return found.filter((d,i)=>found.findIndex(x=>x.id===d.id)===i);
}
export function resolveQuery(k,q={},lang='en'){
 lang=lang==='zh'?'zh':'en';
 const cities=unique(q.cities??[]).map(id=>cityBy(k,id)).filter(Boolean),c=cities[0];
 const limit=Math.min(5,Math.max(1,Number(q.limit)||3)),ascending=q.sort==='asc';
 const m=rankMetric(q.metric,q.intent==='rank_cities'?'green_score':'green_cover_pct');
 const ml=METRICS[m][lang==='zh'?1:0];
 const listFollow=['greenest-cities','most-canopy','green-per-person','philly-greenest'].filter(id=>PRESET_DEFINITIONS.find(p=>p.id===id)?.query.metric!==m).slice(0,3).map(id=>follow(k,id,lang));
 if(q.intent==='rank_cities'){
  if(!cityMetrics.includes(m))return help(k,lang);
  const sorted=[...k.cities].sort((a,b)=>(value(b.metrics,m)-value(a.metrics,m))*(ascending?-1:1));
  const top=sorted.slice(0,limit),leaders=sorted.filter(x=>Math.abs(value(x.metrics,m)-value(top[0].metrics,m))<1e-8);
  const names=leaders.map(x=>x.name).join(T(lang,' and ',' 和 ')),v=formatted(top[0].metrics,m,lang);
  return answer(lang,T(lang,names+(ascending?(leaders.length>1?' have the lowest ':' has the lowest '):(leaders.length>1?' lead in ':' leads in '))+ml.toLowerCase(),names+(ascending?' 的'+ml+'最低':' 的'+ml+'最高')),
   T(lang,'Across the '+k.cohortSize+' study areas, '+names+' '+(leaders.length>1?'each have ':'has ')+v+'. '+(m==='green_score'?'This score averages four equally weighted vegetation indicators.':ml+' is compared using the published city results.'),'在 '+k.cohortSize+' 个研究区域中，'+names+' 的'+ml+'为 '+v+'。'+(m==='green_score'?'综合得分由四项等权重植被指标组成。':'比较依据各城市已发布的测量结果。')),
   {rows:top.map(x=>cityRow(x,m,lang)),sources:uniqueSources(top.flatMap(x=>x.sources).filter(x=>x.label==='City scores')),actions:top.map(x=>mapAction(x,lang,m)),followUps:listFollow,context:{intent:q.intent,metric:m}});
 }
 if(q.intent==='rank_districts'){
  if(!c)return help(k,lang);if(!districtMetrics.includes(m))return mismatch(k,lang,c);
  const top=[...c.districts].sort((a,b)=>(value(b,m)-value(a,m))*(ascending?-1:1)).slice(0,limit);
  return answer(lang,T(lang,top[0].name+' '+(ascending?'has the lowest ':'leads in ')+ml.toLowerCase(),top[0].name+' 的'+ml+(ascending?'最低':'最高')),
   T(lang,'Within '+c.name+', '+top.map(d=>d.name+' has '+formatted(d,m,lang)).join('; ')+'. These are district-wide values from the '+c.imageryYear+' imagery.',
    c.name+' 的区级比较中，'+top.map(d=>d.name+' 为 '+formatted(d,m,lang)).join('，')+'。指标根据 '+c.imageryYear+' 年影像汇总整个规划区。'),
   {rows:top.map(d=>districtRow(c,d,m,lang)),sources:c.sources,actions:top.map(d=>mapAction(c,lang,m,[d],T(lang,'View '+d.name,'查看 '+d.name))),followUps:[districtFollow(c,lang,m),follow(k,'philly-north-south',lang)],context:contextFor(q,c,m)});
 }
 if(q.intent==='compare_cities'){
  if(cities.length<2)return help(k,lang);if(!cityMetrics.includes(m))return help(k,lang);
  const ordered=[...cities].sort((a,b)=>value(b.metrics,m)-value(a.metrics,m)),win=ordered[0],second=ordered[1];
  const tied=Math.abs(value(win.metrics,m)-value(second.metrics,m))<1e-8;
  return answer(lang,tied?T(lang,win.name+' and '+second.name+' are tied on '+ml.toLowerCase(),win.name+' 与 '+second.name+' 的'+ml+'相同'):T(lang,win.name+' has higher '+ml.toLowerCase(),win.name+' 的'+ml+'更高'),
   T(lang,cities.map(x=>x.name+': '+formatted(x.metrics,m,lang)).join('; ')+'. The difference between '+win.name+' and '+second.name+' is '+delta(win.metrics,second.metrics,m,lang)+'.',
    cities.map(x=>x.name+'：'+formatted(x.metrics,m,lang)).join('；')+'。'+win.name+' 与 '+second.name+' 相差 '+delta(win.metrics,second.metrics,m,lang)+'。'),
   {rows:cities.map(x=>cityRow(x,m,lang)),sources:uniqueSources(cities.flatMap(x=>x.sources)),actions:cities.map(x=>mapAction(x,lang,m)),followUps:[districtFollow(win,lang,m),follow(k,'greenest-cities',lang)],context:contextFor(q,undefined,m)});
 }
 if(q.intent==='city_summary'){
  if(!c)return help(k,lang);
  return answer(lang,T(lang,c.name+' at a glance',c.name+' 绿化概况'),
   T(lang,c.name+' has '+formatted(c.metrics,'green_cover_pct',lang)+' vegetation cover and '+formatted(c.metrics,'tree_cover_pct',lang)+' tree canopy. Its green score is '+nf(c.metrics.green_score)+' out of 100, ranked '+c.metrics.green_rank+' among the '+k.cohortSize+' study areas. Green area per resident is '+formatted(c.metrics,'green_m2_per_resident',lang)+'.',
    c.name+' 的植被覆盖率为 '+formatted(c.metrics,'green_cover_pct',lang)+'，树冠覆盖率为 '+formatted(c.metrics,'tree_cover_pct',lang)+'。绿化得分 '+nf(c.metrics.green_score)+' 分，在 '+k.cohortSize+' 个研究区域中排名第 '+c.metrics.green_rank+'；人均植被面积为 '+formatted(c.metrics,'green_m2_per_resident',lang)+'。'),
   {rows:[cityRow(c,'green_cover_pct',lang)],sources:c.sources,actions:[mapAction(c,lang)],
    followUps:[{label:T(lang,'Where is '+c.name+' greenest?',c.name+' 哪里最绿？'),question:T(lang,'Where is '+c.name+' greenest?',c.name+' 哪个区绿化最好？')},districtFollow(c,lang)],context:contextFor(q,c,m)});
 }
 if(q.intent==='district_summary'||q.intent==='compare_districts'){
  if(!c)return help(k,lang);if(!districtMetrics.includes(m))return mismatch(k,lang,c);
  const ds=findDistricts(c,q.districts??[]);if(!ds.length)return help(k,lang);
  return answer(lang,T(lang,ds.map(d=>d.name).join(' and '),ds.map(d=>d.name).join(' 与 ')),
   T(lang,'In '+c.name+', '+ds.map(d=>d.name+' has '+formatted(d,m,lang)+' '+ml.toLowerCase()).join('; ')+'.',
    c.name+' 的'+ml+'比较：'+ds.map(d=>d.name+' 为 '+formatted(d,m,lang)).join('；')+'。'),
   {rows:ds.map(d=>districtRow(c,d,m,lang)),sources:c.sources,actions:ds.map(d=>mapAction(c,lang,m,[d],T(lang,'View '+d.name,'查看 '+d.name))),followUps:[districtFollow(c,lang,m)],context:contextFor(q,c,m,ds)});
 }
 if(q.intent==='north_south'){
  const phl=cityBy(k,'philadelphia');if(!districtMetrics.includes(m))return mismatch(k,lang,phl);
  const groups=[{id:'south-philadelphia',name:T(lang,'South Philadelphia','南费城'),names:['South','Lower South']},{id:'north-philadelphia',name:T(lang,'North Philadelphia','北费城'),names:['Lower North','North','Upper North']}];
  const areas=groups.map(g=>{
   const ds=findDistricts(phl,g.names),land=ds.reduce((a,d)=>a+d.land_m2,0),tree=ds.reduce((a,d)=>a+d.tree_m2,0),low=ds.reduce((a,d)=>a+d.low_vegetation_m2,0);
   return {...g,ds,land_m2:land,tree_m2:tree,low_vegetation_m2:low,green_cover_pct:100*(tree+low)/land,tree_cover_pct:100*tree/land,low_vegetation_pct:100*low/land};
  });
  const [s,n]=areas,win=value(s,m)>value(n,m)?s:n;
  return answer(lang,T(lang,win.name+' has higher '+ml.toLowerCase(),win.name+' 的'+ml+'更高'),
   T(lang,'For '+ml.toLowerCase()+', '+s.name+' has '+formatted(s,m,lang)+' and '+n.name+' has '+formatted(n,m,lang)+'. This comparison groups South with Lower South, and Lower North with North and Upper North. Coverage is weighted by observed land area.',
    '比较'+ml+'，南费城为 '+formatted(s,m,lang)+'，北费城为 '+formatted(n,m,lang)+'。这里将 South 与 Lower South 合并为南费城，将 Lower North、North、Upper North 合并为北费城，按观测陆地面积加权计算。'),
   {rows:areas.map(a=>districtRow(phl,a,m,lang)),sources:phl.sources,actions:areas.map(a=>mapAction(phl,lang,m,a.ds,T(lang,'View '+a.name,'查看'+a.name))),followUps:[districtFollow(phl,lang,m),follow(k,'philly-greenest',lang)],context:{intent:'north_south',city:'philadelphia',cities:['philadelphia'],metric:m}});
 }
 if(q.intent==='score_method'){
  return answer(lang,T(lang,'Four indicators with equal weight','四项指标，等权重'),
   T(lang,'The green score averages percentile scores for vegetation cover, tree canopy cover, vegetation within Census urban areas, and green area per person. Each contributes 25%. Percentiles compare the 16 study areas on a 0–100 scale. Income and population density are background information; solar is reported separately.',
    '绿化得分由植被覆盖率、树冠覆盖率、Census 城市化区域内的植被覆盖率、人均植被面积四项百分位得分取平均，每项权重 25%。百分位在 16 个研究区域内换算为 0–100 分。收入和人口密度作为背景信息，光伏单独展示。'),
   {sources:[methodSource('index','Green index methodology'),{label:'City scores',href:'data/municipal_scores.json'}],actions:[{label:T(lang,'Explore the method','查看计算方法'),href:'#/method/index'},{label:T(lang,'Compare cities','查看城市数据'),href:'#/data'}],followUps:[follow(k,'greenest-cities',lang)]});
 }
 if(q.intent==='accuracy'){
  const a=k.accuracy,u=a.binary_vegetation_iou.find(x=>x.name==='U-Net').value,mi=a.four_class_mean_iou.find(x=>x.name==='U-Net').value;
  return answer(lang,T(lang,'Philadelphia vegetation IoU is '+nf(u,2),'费城植被 IoU 为 '+nf(u,2)),
   T(lang,'On '+a.test_spatial_blocks+' spatially held-out Philadelphia blocks, U-Net vegetation IoU is '+nf(u,2)+' and four-class mean IoU is '+nf(mi,2)+'. NDVI is slightly higher for vegetation versus non-vegetation; U-Net also separates canopy from grass and shrubs. Across the full city, predicted vegetation cover is '+nf(a.unet.vegetation_pct)+'%, compared with '+nf(a.official.vegetation_pct)+'% in the '+a.reference_product_year+' reference product.',
    '在费城 '+a.test_spatial_blocks+' 个空间留出块上，U-Net 植被 IoU 为 '+nf(u,2)+'，四分类平均 IoU 为 '+nf(mi,2)+'。NDVI 在植被与非植被二分类中略高，U-Net 则能进一步区分树冠与草灌木。全市预测植被覆盖率为 '+nf(a.unet.vegetation_pct)+'%，'+a.reference_product_year+' 年参考产品为 '+nf(a.official.vegetation_pct)+'%。'),
   {sources:[{label:'Philadelphia test report',href:'data/philadelphia/vegetation-2d/test_report.json'},methodSource('validation','Vegetation validation')],actions:[{label:T(lang,'See model comparison','查看模型比较'),href:'#/method/validation'}],followUps:[follow(k,'green-score',lang),follow(k,'solar-improvement',lang)]});
 }
 if(q.intent==='solar_availability'||q.intent==='solar_ranking'){
  const complete=k.cities.filter(x=>x.solarStatus==='complete').sort((a,b)=>b.solar.coverage_percent-a.solar.coverage_percent),pre=k.cities.filter(x=>x.solarStatus==='preliminary');
  const head=q.intent==='solar_ranking'?T(lang,complete[0].name+' leads among the three citywide products',complete[0].name+' 在三个全市产品中最高'):T(lang,'Three citywide maps and three preliminary products','三个全市光伏地图，三个初步产品');
  return answer(lang,head,T(lang,'Citywide rooftop PV results cover '+complete.map(x=>x.name).join(', ')+'. '+pre.map(x=>x.name).join(', ')+' have preliminary products. Coverage divides mapped panel area by observed roof area; each city uses its reported imagery year.',
    '已有全市屋顶光伏结果的城市为 '+complete.map(x=>x.name).join('、')+'。'+pre.map(x=>x.name).join('、')+' 有初步产品。覆盖率为标绘光伏面积除以观测屋顶面积，各城市采用其标注年份的影像。'),
   {rows:complete.map(x=>({id:x.id,label:x.name,city:x.id,metrics:[field('solar_cover_pct',x.solar.coverage_percent,lang),field('pv_m2',x.solar.pv_m2,lang)]})),
    sources:complete.map(x=>({label:x.name+' rooftop PV',href:'data/home-story/solar/story.json',year:String(x.solar.year)})),
    actions:[...complete,...pre].map(x=>({label:T(lang,'Open '+x.name,'查看 '+x.name),href:'#/city/'+x.id+'/solar',city:x.id,layer:'solar'})),
    followUps:[follow(k,'solar-improvement',lang)],context:{intent:q.intent}});
 }
 if(q.intent==='solar_summary'){
  if(!c)return help(k,lang);
  const s=c.solar;
  return answer(lang,T(lang,c.name+' rooftop solar',c.name+' 屋顶光伏'),
   s?T(lang,'Mapped panels cover '+nf(s.pv_m2,0)+' m², or '+nf(s.coverage_percent,3)+'% of '+nf(s.observed_roof_m2,0)+' m² of observed roof area. Imagery year: '+s.year+'.',
    '标绘光伏面积为 '+nf(s.pv_m2,0)+' 平方米，占 '+nf(s.observed_roof_m2,0)+' 平方米观测屋顶面积的 '+nf(s.coverage_percent,3)+'%。影像年份为 '+s.year+'。'):
    c.solarStatus==='preliminary'?T(lang,c.name+' has a preliminary solar product. Open the map to inspect the mapped samples or candidates.',c.name+' 有初步光伏产品，可以打开地图查看样本或候选对象。'):
    T(lang,c.name+' currently has vegetation and canopy results. Solar maps are available for the cities listed below.',c.name+' 目前提供植被与树冠结果，可通过下方问题查看已有光伏地图的城市。'),
   {rows:s?[{id:c.id,label:c.name,city:c.id,metrics:[field('solar_cover_pct',s.coverage_percent,lang),field('pv_m2',s.pv_m2,lang)]}]:[],
    sources:s?[{label:c.name+' rooftop PV',href:'data/home-story/solar/story.json',year:String(s.year)}]:[],
    actions:c.solarStatus==='unavailable'?[mapAction(c,lang)]:[{label:T(lang,'Open solar map','打开光伏地图'),href:'#/city/'+c.id+'/solar',city:c.id,layer:'solar'}],
    followUps:[follow(k,'solar-cities',lang),follow(k,'solar-improvement',lang)],context:{intent:q.intent,city:c.id,cities:[c.id]}});
 }
 if(q.intent==='solar_improvement'){
  const d=k.solarImprovement,[b,a]=d.series;
  return answer(lang,T(lang,'Local training recovered more solar area','本地训练找回更多光伏面积'),
   T(lang,'The workflow added local panel masks, confusing non-solar roofs as hard negatives, alignment checks and validation-based threshold selection. On the same '+d.sites+' held-out DFW sites, recall increased from '+nf(100*b.recall)+'% to '+nf(100*a.recall)+'%, IoU from '+nf(100*b.iou)+'% to '+nf(100*a.iou)+'%, and precision from '+nf(100*b.precision)+'% to '+nf(100*a.precision)+'%. Human review and AI-assisted tracing supported labels. A separate 32-case vision-language pilot evaluated review assistance.',
    '优化包括本地面板掩膜、易混淆非光伏屋顶的难负样本、影像配准检查和基于验证数据的阈值选择。在同一组 '+d.sites+' 个 DFW 留出地点上，召回率由 '+nf(100*b.recall)+'% 提高到 '+nf(100*a.recall)+'%，IoU 由 '+nf(100*b.iou)+'% 提高到 '+nf(100*a.iou)+'%，精确率由 '+nf(100*b.precision)+'% 提高到 '+nf(100*a.precision)+'%。人工复核和 AI 辅助描绘支持标注，另有独立的 32 个案例视觉语言模型辅助复核试验。'),
   {rows:[b,a].map((x,i)=>({id:i?'local':'baseline',label:T(lang,i?'Local model':'Baseline',i?'本地模型':'基线'),city:'dallas-fort-worth',metrics:['precision','recall','iou'].map(key=>field(key,100*x[key],lang))})),
    sources:[{label:'DFW held-out comparison',href:'data/home-story/solar/story.json'},methodSource('before-after','Solar optimization')],
    actions:[{label:T(lang,'See before and after','查看优化对比'),href:'#/method/before-after'}],followUps:[follow(k,'solar-cities',lang)]});
 }
 return help(k,lang);
}
function norm(s){return String(s??'').normalize('NFKC').toLowerCase().trim().replace(/[–—]/g,'-')}
function escape(s){return s.replace(/[.*+?^$()|[\]\\]/g,'\\$&')}
function hasName(text,name){
 const n=norm(name);return /[\u3400-\u9fff]/.test(n)?text.includes(n):new RegExp('(?<![\\p{L}\\p{N}])'+escape(n)+'(?![\\p{L}\\p{N}])','u').test(text);
}
function mentionedCities(k,text){return k.cities.map(c=>({c,p:Math.min(...c.aliases.filter(a=>hasName(text,a)).map(a=>text.indexOf(norm(a))))})).filter(x=>Number.isFinite(x.p)).sort((a,b)=>a.p-b.p).map(x=>x.c.id)}
export function findCities(k,question){return mentionedCities(k,norm(question))}
function mentionedDistricts(c,text){
 if(!c)return [];
 const matches=c.districts.flatMap(d=>[d.name,...(d.aliases??[])].filter(a=>hasName(text,a)).map(a=>({d,a:norm(a)}))).sort((a,b)=>b.a.length-a.a.length);
 const picked=[];let masked=text;
 for(const x of matches){if(masked.includes(x.a)&&!picked.some(d=>d.id===x.d.id)){picked.push(x.d);masked=masked.replace(x.a,' '.repeat(x.a.length))}}
 return picked.map(d=>d.id);
}
function metricFrom(text){
 if(/per.capita|per.person|per.resident|人均/.test(text))return 'green_m2_per_resident';
 if(/canop|tree|树|樹/.test(text))return 'tree_cover_pct';
 if(/urbanized|urbanised|built.up|建成区|城市化/.test(text))return 'urban_green_cover_pct';
 if(/grass|shrub|草|灌木/.test(text))return 'low_vegetation_pct';
 if(/total.*area|面积最大|面积最多|总.*面积|largest.*area/.test(text))return 'green_area_km2';
 if(/cover|覆盖|覆蓋/.test(text))return 'green_cover_pct';
 if(/score|index|得分|指数|指數/.test(text))return 'green_score';
 return null;
}
export function answerQuestion(k,input={}){
 const question=String(input.question??'').trim().slice(0,1600),text=norm(question),ctx=input.context??{};
 const lang=input.language==='zh'||(input.language!=='en'&&/[\u3400-\u9fff]/.test(question))?'zh':'en';
 if(input.presetId){
  const p=PRESET_DEFINITIONS.find(x=>x.id===input.presetId);if(!p)return null;
  return {...resolveQuery(k,p.query,lang),engine:'preset'};
 }
 if(!question)return null;
 const exact=PRESET_DEFINITIONS.find(p=>Object.values(p.question).some(s=>norm(s).replace(/[?.!？。！]/g,'')===text.replace(/[?.!？。！]/g,'')));
 if(exact)return {...resolveQuery(k,exact.query,lang),engine:'preset'};
 const explicitCities=mentionedCities(k,text);
 const globalQuestion=/which cit|greenest cit|cities.*(green|canop)|哪个城市|哪座城市|哪些城市|城市.*(最绿|最多|最高)/.test(text)&&explicitCities.length===0;
 let cities=explicitCities;
 const isFollow=/^(and|what about|how about|then|only|那|如果|只|换|換|那么|那麼)/.test(text);
 if(!globalQuestion&&!cities.length&&ctx.cities?.length)cities=ctx.cities.filter(id=>cityBy(k,id));
 if(!globalQuestion&&!cities.length&&ctx.city)cities=[ctx.city];
 const c=cityBy(k,cities[0]),ds=mentionedDistricts(c,text),metric=metricFrom(text);
 const common={cities,metric:metric??(isFollow?ctx.metric:undefined)??'green_cover_pct',limit:3,sort:/least|lowest|最少|最低/.test(text)?'asc':'desc'};
 const ask=q=>resolveQuery(k,{...common,...q},lang);
 if(/how.*(score|index).*(calculat|work)|score.*formula|指数.*(算|计算)|得分.*(算|计算)|怎么.*(得分|指数)|如何.*(得分|指数)/.test(text))return ask({intent:'score_method'});
 if(/accurac|how accurate|iou|评估|准确|可信|准确率/.test(text)&&!/solar|pv|光伏|太阳能/.test(text))return ask({intent:'accuracy'});
 if(/solar|photovoltaic|\bpv\b|光伏|太阳能|太陽能/.test(text)){
  if(/improv|optimi|train|误|漏|优化|训练/.test(text))return ask({intent:'solar_improvement'});
  if(/highest|most|最高|最多/.test(text))return ask({intent:'solar_ranking'});
  if(cities.length===1)return ask({intent:'solar_summary'});
  if(/cities|city|map|哪些|城市|地图/.test(text))return ask({intent:'solar_availability'});
 }
 if((/south.*(philly|philadelphia)|南费城|南費城/.test(text)&&/north.*(philly|philadelphia)|北费城|北費城/.test(text))||
  (cities.includes('philadelphia')&&/\bnorth\b|北/.test(text)&&/\bsouth\b|南/.test(text)))
  return ask({intent:'north_south',cities:['philadelphia'],metric:metric??'green_cover_pct'});
 if(isFollow&&metric&&ctx.intent&&!globalQuestion){
  const safeIntent=QUERY_INTENTS.includes(ctx.intent)?ctx.intent:null;
  if(safeIntent)return ask({intent:safeIntent,districts:ctx.districtIds??[]});
 }
 const comparison=/compar|versus|\bvs\b|greener than|比较|比較|相比|还是|還是|和.*(更|绿|綠)|与.*(更|绿)/.test(text);
 if(comparison&&cities.length>=2)return ask({intent:'compare_cities',metric:metric??'green_cover_pct'});
 if(ds.length){return ask({intent:ds.length>1?'compare_districts':'district_summary',districts:ds})}
 if(/walk|accessible|accessibility|income|afford|人口|人数|居民|收入|步行|可达|可達|inhabitant|neighbou?r/.test(text)&&metric!=='green_m2_per_resident')return null;
 if(comparison&&cities.length<2)return null;
 if(c&&(/where|which.*(district|neighbo)|greenest|most.*(green|canop|tree)|哪个区|哪個區|哪个district|哪個district|district.*(最多|最高)|哪里|哪边|哪裡|哪裏|哪兒|哪儿/.test(text)))
  return ask({intent:'rank_districts',cities:[c.id],metric:metric??'green_cover_pct'});
 if((/which cit|greenest cit|cities.*(green|canop)|哪个城市|哪座城市|哪些城市|城市.*(最绿|最多|最高)/.test(text))&&!c)
  return ask({intent:'rank_cities',cities:[],metric:metric??'green_score'});
 if(cities.length===1&&(/green|vegetation|canop|tree|绿|綠|植被|树/.test(text)||c.aliases.some(a=>norm(a)===text)))return ask({intent:'city_summary',cities:[c.id]});
 if(/^(hi|hello|你好|您好|help|帮助)[!！。.]?$/.test(text))return help(k,lang);
 return null;
}

