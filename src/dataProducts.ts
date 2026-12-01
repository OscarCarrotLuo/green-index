// The Data page's published downloads (plain module so tests can check every file exists).
export const vegBase=(id:string)=>id==='philadelphia'?'data/philadelphia/vegetation-2d':`data/${id}/vegetation-districts-v1`;
export const VEG_FILES=(id:string):[string,string][]=>[['districts.csv','CSV'],['districts.geojson','GeoJSON'],['summary.json','Summary'],[id==='philadelphia'?'test_report.json':'evaluation.json','Evaluation']];
/** The six published rooftop-solar products: three accepted city maps and three preliminary samples. */
export const SOLAR_PRODUCTS:Record<string,{base:string;files:[string,string][]}>={
 'philadelphia':{base:'data/philadelphia/solar-reviewed-corrections-v3',files:[['areas.csv','Districts CSV'],['buildings.csv','Buildings CSV'],['evaluation.json','Evaluation'],['provenance.json','Provenance']]},
 'san-francisco':{base:'data/san-francisco/solar-reviewed-corrections-v1',files:[['areas.csv','Districts CSV'],['buildings.csv','Buildings CSV'],['evaluation.json','Evaluation'],['provenance.json','Provenance']]},
 'dallas-fort-worth':{base:'data/dallas-fort-worth/solar-citywide-2015-v2',files:[['areas.csv','Districts CSV'],['areas.geojson','Districts GeoJSON'],['evaluation.json','Evaluation'],['provenance.json','Provenance']]},
 'new-york':{base:'data/new-york/solar-preliminary-v1',files:[['metadata.json','Metadata'],['predictions.geojson','Candidates'],['sites.geojson','Sites']]},
 'los-angeles':{base:'data/los-angeles/solar-preliminary-v1',files:[['metadata.json','Metadata'],['predictions.geojson','Predictions'],['sites.geojson','Sites']]},
 'chicago':{base:'data/chicago/solar-preliminary-v1',files:[['metadata.json','Metadata'],['predictions.geojson','Predictions'],['sites.geojson','Sites']]},
};
