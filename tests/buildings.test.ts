import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSummary,parseDistricts,buildingColor,buildingOpacity,districtColor,classColors,probabilities,quantileBreaks,ratio,ratioLabel,hasPoints,fmtEnergy,percent,geometryValue,geometryLabel,referenceUses,unavailable,useModel,ENERGY,RATIO,NO_VALUE} from '../src/philadelphia/buildingModel.ts';

const raw={period:'2017–2018',
 classes:[{code:4,id:'other',label:'Other building',eui_ref:null,storey_m:null},{code:1,id:'multifamily',label:'Multifamily',eui_ref:180,storey_m:3},{code:2,id:'office',label:'Office',eui_ref:230,storey_m:4},{code:3,id:'education',label:'Education',eui_ref:200,storey_m:4}],
 city:{buildings:546078,modeled_buildings:41000,gfa_m2:9e7,energy_gwh:15200,by_class:[]},
 breaks:{e:[50,150,400,1200],eui:[150,190,220,260]},tiles:{minzoom:14,maxzoom:15,bounds:[-75.28,39.86,-74.95,40.14]},sources:[{label:'Footprints',url:'https://example.org'}]};

test('summary classes are sorted by code and keep a null reference EUI',()=>{
 const s=parseSummary(raw);
 assert.deepEqual(s.classes.map(c=>c.code),[1,2,3,4]);
 assert.equal(s.classes[3].eui_ref,null);
 assert.equal(s.city.modeled_buildings,41000);
});
test('summary without ascending breaks or classes is rejected',()=>{
 assert.throws(()=>parseSummary({...raw,breaks:{e:[5,1],eui:[1]}}),/breaks/);
 assert.throws(()=>parseSummary({...raw,classes:[]}),/classes/);
});
test('districts accept a bare list or a wrapped list',()=>{
 const row={id:'CTR',buildings:10,modeled_buildings:4,energy_gwh:1.5,energy_gwh_km2:3};
 assert.equal(parseDistricts([row])[0].id,'CTR');
 assert.equal(parseDistricts({districts:[row]})[0].matched_o,0);
 assert.throws(()=>parseDistricts({}),/list/);
});
test('energy colour steps on the exported breaks and greys out unmodeled buildings',()=>{
 const s=parseSummary(raw),expr=buildingColor('energy',s,'r') as unknown[];
 assert.deepEqual(expr[1],['has','e']);
 assert.deepEqual(expr[2],['step',['get','e'],ENERGY[0],50,ENERGY[1],150,ENERGY[2],400,ENERGY[3],1200,ENERGY[4]]);
 assert.equal(expr[3],NO_VALUE);
});
test('use colours give reference uses a hue and Other building grey',()=>{
 const s=parseSummary(raw),colors=classColors(s.classes);
 assert.notEqual(colors.get(1),colors.get(2));
 assert.equal(colors.get(4),'#8a929b');
 const expr=buildingColor('use',s,'r') as unknown[];
 assert.equal(expr[0],'match');assert.deepEqual(expr[1],['get','u']);assert.equal(expr.at(-1),NO_VALUE);
});
test('comparison colour is log2(model / reference) on symmetric breaks',()=>{
 const expr=buildingColor('check',parseSummary(raw),'o') as unknown[];
 const step=expr[2] as unknown[];
 assert.deepEqual(step[1],['/',['ln',['/',['get','e'],['get','o']]],Math.LN2]);
 assert.deepEqual(step.slice(2),[RATIO[0],-1,RATIO[1],-.32,RATIO[2],.32,RATIO[3],1,RATIO[4]]);
});
test('use mode fades low-confidence buildings; other modes keep one opacity',()=>{
 assert.deepEqual(buildingOpacity('use',.8,'r'),['interpolate',['linear'],['coalesce',['get','c'],50],25,.28,90,.8]);
 assert.equal(buildingOpacity('energy',.8,'r'),.8);
 assert.equal(buildingOpacity('check',.8,'o'),.8);
});
test('district quantiles round to two significant figures and stay unique',()=>{
 assert.deepEqual(quantileBreaks([1,1,1,1,1]),[1]);
 assert.deepEqual(quantileBreaks([1.234,2.345,3.456,4.567,5.678,6.789]),[2.3,3.5,4.6,5.7]);
 const {fill,colorOf,palette}=districtColor(parseDistricts([{id:'A',buildings:1,modeled_buildings:1,energy_gwh:1,energy_gwh_km2:1},{id:'B',buildings:1,modeled_buildings:1,energy_gwh:9,energy_gwh_km2:9}]));
 assert.equal((fill as unknown[])[0],'match');
 assert.equal(colorOf(9),palette.at(-1));
});
test('use probabilities read p1…pN, highest first',()=>{
 const s=parseSummary(raw);
 assert.deepEqual(probabilities({id:'x',p1:12,p2:71,p3:9,p4:8},s.classes).map(p=>[p.label,p.pct]),[['Office',71],['Multifamily',12],['Education',9],['Other building',8]]);
 assert.deepEqual(probabilities({id:'x'},s.classes),[]);
});
test('ratios and labels',()=>{
 assert.equal(ratio(200,100),1);assert.equal(ratio(100,undefined),null);assert.equal(ratio(0,100),null);
 assert.equal(ratioLabel(-1),'0.5×');assert.equal(ratioLabel(-.32),'0.8×');assert.equal(ratioLabel(.32),'1.25×');assert.equal(ratioLabel(1),'2×');assert.equal(ratioLabel(3.7),'13×');
});
test('scatter needs at least one positive pair',()=>{
 assert.equal(hasPoints(null),false);assert.equal(hasPoints({n:0,median_ape:null,spearman:null,points:[]}),false);
 assert.equal(hasPoints({n:1,median_ape:.2,spearman:null,points:[[10,12]]}),true);
});
test('headline energy keeps two to three significant figures',()=>{
 assert.equal(fmtEnergy(15234.4),'15,234');assert.equal(fmtEnergy(42.37),'42.4');assert.equal(fmtEnergy(3.456),'3.46');assert.equal(fmtEnergy(null),'—');
});
test('fractions always read as percentages, including errors above 100%',()=>{
 assert.equal(percent(.35),'35%');assert.equal(percent(1.35),'135%');assert.equal(percent(.041,1),'4.1%');assert.equal(percent(null),'—');
 assert.equal(geometryValue('area_median_ape',1.35),'135%');assert.equal(geometryValue('use_agreement',.64),'64%');
 assert.equal(geometryValue('height_mae_m',2.43),'2.4 m');assert.equal(geometryValue('n',53743),'53,743');assert.equal(geometryValue('mean_iou',.71),'0.71');
 assert.equal(geometryLabel('area_median_ape'),'Floor area median error');assert.equal(geometryLabel('roof_overlap'),'Roof overlap');
});
test('q is renormalised over the classes with a reference EUI',()=>{
 assert.deepEqual(referenceUses(parseSummary(raw).classes).map(c=>c.label),['Multifamily','Office','Education']);
});
test('a missing estimate names the use, or shows the inputs that exist',()=>{
 const classes=parseSummary(raw).classes;
 assert.equal(unavailable({id:'x',u:4,h:9},classes),'Other building has no reference EUI');
 assert.equal(unavailable({id:'x',u:1,h:7.62,roof_share_2018:.18},classes),'Height 7.6 m · 2018 roof pixels 18%');
 assert.equal(unavailable({id:'x',u:2,roof_share_2018:.05},classes),'2018 roof pixels 5%');
 assert.equal(unavailable({id:'x',u:2},classes),'');
});
test('use model reads source, pretraining and local training, with the U-Net test baseline',()=>{
 const m=useModel({building_use_model:{name:'finetuned_image_geometry',architecture:'ResNet-18 + building geometry',pretrained:'ImageNet-1K V1',trained:'Philadelphia classifier and final ResNet block',input:'RGB crop',checkpoint_sha256:'abc',baseline_test:{n:900,macro_f1:.3378}}});
 assert.deepEqual(m?.rows,[['Model','ResNet-18 + building geometry'],['Pretrained','ImageNet-1K V1'],['Trained locally','Philadelphia classifier and final ResNet block'],['Input','RGB crop']]);
 assert.equal(m?.baseline,.3378);
 assert.equal(useModel({}),null);assert.equal(useModel(undefined),null);
 assert.equal(useModel({building_use_model:{pretrained:'ImageNet-1K V1',baseline_test:null}})?.baseline,null);
});
