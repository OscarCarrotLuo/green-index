import {useState} from 'react';
import {ArrowLeft,Plus,Minus,Maximize2} from 'lucide-react';
import {lenses,type Lens} from '../data';
import type {Back} from '../Workspace';
import {usePhiladelphia} from './data';
import ResearchMap,{type MapCommand} from './ResearchMap';
import {useVegetation,VegetationPanel,VegetationLegend,DistrictTooltip,boundsOf,type Example} from './Vegetation';
import type {Geometry} from 'geojson';
import {useBuildings,BuildingPanel,BuildingLegend,BuildingTooltip,buildingBase} from './Buildings';
import {BUILDING_MINZOOM,type BuildingProps} from './buildingModel';
import {useSolar,SolarPanel,SolarLegend,SolarTooltip} from './Solar';
import {useSolarCity,SolarCityPanel,SolarCityLegend,SolarCityTooltip,cityLayer} from './SolarCity';
import {useSolarRetraining} from './SolarRetrain';
import type {CityHit,CityImagery} from './solarCityMap';
import type {Chip} from './solarCityModel';
import {solarBase} from './assets';
import {PhiladelphiaResults} from './Results';
import './philadelphia.css';
import {CityLensNav} from '../CityLensNav';
const titles:Record<Lens,string>={satellite:'Philadelphia research',vegetation:'Vegetation & tree canopy',buildings:'Building energy',solar:'Rooftop solar research'};

// The results panel is docked beside the map for every lens; there is no
// separate summary bar or launcher, so each value appears in one place.
export default function PhiladelphiaWorkspace({lens,back,onData}:{lens:Lens;back:Back;onData:()=>void}){
 const opacity=80;
 const [threeD,setThreeD]=useState(false),[zoomed,setZoomed]=useState(false),[cityImagery,setCityImagery]=useState<CityImagery>('off');
 // Roof polygons wait until the solar map is close enough to draw them and the roof layer is on.
 // The citywide export leads the solar lens; without it the six-area trial, then the earlier development panel, remain.
 const c=useSolarCity(lens==='solar',lens==='solar',lens==='solar'&&zoomed);
 const city=lens==='solar'&&!c.missing;
 const rt=useSolarRetraining(city,city&&c.tab==='model');
 // Citywide footprints reuse the building-energy tiles.
 const {data,error,retry}=usePhiladelphia(lens==='solar'&&c.missing),v=useVegetation(lens==='vegetation'||lens==='satellite'),b=useBuildings(lens==='buildings'||city);
 const s=useSolar(lens==='solar'&&c.missing,lens==='solar'&&zoomed&&c.missing);
 const solarRoofs=s.showRoofs;
 const [site,setSite]=useState('phl_04'),[command,setCommand]=useState<MapCommand>({id:0,action:'reset'});
 // One map serves every lens, so a lens change returns to the whole city in 2D.
 const [shownLens,setShownLens]=useState(lens);
 if(shownLens!==lens){setShownLens(lens);v.setPixels(false);setThreeD(false);b.setBuilding(null);s.setSelected('');c.setDistrict('');c.setCell('');c.setBuilding(null);setCommand(c=>({id:c.id+1,action:'reset'}))}
 const control=(action:string,extra:Omit<MapCommand,'id'|'action'>={})=>{if(action==='reset')setThreeD(false);setCommand(c=>({id:c.id+1,action,...extra}))};
 const districtBounds=(id:string)=>{const f=v.districts?.features.find(x=>x.properties.id===id);return f?boundsOf(f.geometry):undefined};
 // Selecting a district highlights it in place; only the pixel view moves the camera to it.
 const chooseDistrict=(id:string)=>{v.setSelected(id);const bounds=id&&districtBounds(id);if(v.pixels&&bounds)control('area',{bounds,zoom:14.5})};
 // Pixels are only legible close up: open them on the chosen district, or Center City.
 const setPixels=(on:boolean)=>{v.setPixels(on);const bounds=districtBounds(v.selected||'CTR');on&&bounds?control('area',{bounds,zoom:14.5}):control('reset')};
 const changeSource:typeof v.changeSource=s=>{if(v.pixels&&s!=='model')control('reset');v.changeSource(s)};
 const showExample=(x:Example)=>{v.setMetric('vegetation');v.changeSource('model');v.setPixels(true);control('point',{center:x.center,zoom:16})};
 const panel={...v,setPixels,changeSource};
 // A building district opens at its centre, close enough for the footprints to draw.
 const chooseBuildingDistrict=(id:string)=>{b.setSelected(id);b.setBuilding(null);const label=b.shape(id)?.label;if(label)control('point',{center:label,zoom:BUILDING_MINZOOM+.6});else if(!id)control('reset')};
 const chooseBuilding=(p:BuildingProps|null)=>{b.setBuilding(p);if(p?.d)b.setSelected(String(p.d))};
 // A trial area opens framed in full; clearing it returns to the city.
 const chooseSolarArea=(id:string)=>{s.setSelected(id);const f=s.areas?.features.find(x=>x.properties.id===id);if(f)control('area',{bounds:boundsOf(f.geometry as Geometry),zoom:17,minZoom:s.summary?.tiles.pv.minzoom});else control('reset')};
 // A district from the list opens framed at city scale, where the choropleth still reads; clearing it returns to the city.
 const chooseCityDistrict=(id:string)=>{c.setDistrict(id);c.setCell('');c.setBuilding(null);const f=c.areas?.features.find(x=>x.properties.id===id);if(f)control('area',{bounds:boundsOf(f.geometry as Geometry),zoom:13.5});else control('reset')};
 // On the map a pick selects in place; a predicted-PV point at city scale also flies to its building.
 const pickCity=(hit:CityHit)=>{
  if(!hit){if(zoomed)c.setBuilding(null);else{c.setDistrict('');c.setCell('')}return}
  const p=hit.properties;
  if(hit.kind==='area'){const id=String(p.id);c.setDistrict(c.district===id?'':id);c.setBuilding(null);return}
  if(hit.kind==='cell'){const id=String(p.id);c.setCell(c.cell===id?'':id);c.setBuilding(null);return}
  const id=String(hit.kind==='footprint'?p.id:p.building_id);c.pickBuilding(id,typeof p.d==='string'?p.d:undefined);
  const center=c.index.get(id)?.center;if(hit.kind==='point'&&center)control('point',{center,zoom:18});
 };
 // On a phone the panel sits below the map: bring the map back into view.
 const showChip=(chip:{center:[number,number]})=>{control('point',{center:chip.center,zoom:19});if(window.innerWidth<1000)window.scrollTo({top:0,behavior:'smooth'})};
 const bld=lens==='buildings';
 // Until the segmentation export is published, the solar lens keeps the earlier development panel.
 const sol=lens==='solar'&&c.missing&&!s.missing;
 return <main className={`workspace phl-workspace lens-${lens}`} style={{'--lens-color':lenses[lens].color} as React.CSSProperties}>
  <div className="phl-stage">
   <ResearchMap lens={lens} opacity={opacity} satellite command={command} onSite={setSite}
    districts={v.districts??b.shapes} districtFill={bld?(b.mode==='energy'?b.choropleth.fill:null):v.fill} pixels={v.pixels} tileBounds={v.summary?.tile_bounds??null}
    selected={bld?b.selected:v.selected} hovered={bld?b.hovered:v.hovered} onHover={bld?b.setHovered:v.setHovered} onDistrict={bld?chooseBuildingDistrict:chooseDistrict}
    buildings={{base:buildingBase,tiles:b.summary?.tiles??null,color:b.color,opacity:b.opacity(opacity/100),selected:b.building?.id??'',threeD:bld&&threeD}} onBuilding={chooseBuilding} onZoomBand={setZoomed}
    solar={{base:solarBase,tiles:s.summary?.tiles??null,attribution:s.summary?.imagery.label??'',areas:s.areas,roofs:s.roofs,showPV:s.showPV,showRoofs:solarRoofs,selected:s.selected,hovered:s.hovered,live:!!s.summary&&!!s.areas}} onSolarArea={chooseSolarArea} onSolarHover={s.setHovered}
    solarCity={cityLayer(c,city)} onCityPick={pickCity} onCityHover={c.setHovered} onCityImagery={setCityImagery}
    tooltip={(properties,kind)=>kind==='city'?<SolarCityTooltip c={c} hit={{kind:properties.__hit as NonNullable<CityHit>['kind'],properties}}/>:kind==='area'||kind==='roof'?<SolarTooltip s={s} properties={properties} kind={kind}/>:bld?<BuildingTooltip b={b} properties={properties} kind={kind}/>:<DistrictTooltip v={v} properties={properties}/>}/>
   <div className="workspace-vignette"/>
   <div className="workspace-heading"><a href={back.href} className="back-link"><ArrowLeft size={16}/>{back.label}</a><h1>Philadelphia</h1></div>
   {lens==='vegetation'&&v.districts&&<VegetationLegend v={v}/>}
   {bld&&b.summary&&<BuildingLegend b={b} zoomed={zoomed} threeD={threeD}/>}
   {city&&c.summary&&<SolarCityLegend c={c} zoomed={zoomed} imagery={cityImagery} rt={rt}/>}
   {sol&&s.summary&&<SolarLegend s={s} zoomed={zoomed}/>}
   <CityLensNav city="philadelphia" lens={lens}/>
   <div className="map-control-stack"><button className="map-north" aria-label="Reset map to north" onClick={()=>control('north')}><span>N</span><svg viewBox="0 0 22 30" aria-hidden="true"><path d="m11 2 8 24-8-5-8 5Z" fill="none" stroke="currentColor"/><path d="m11 2 0 19-8 5Z" fill="currentColor"/></svg></button><div className="map-tools glass"><button aria-label="Zoom in" onClick={()=>control('in')}><Plus size={20}/></button><button aria-label="Zoom out" onClick={()=>control('out')}><Minus size={20}/></button><button aria-label="Reset map view" onClick={()=>control('reset')}><Maximize2 size={18}/></button>{bld&&<button aria-label="Show buildings in 3D" aria-pressed={threeD} className={threeD?'tool-active':''} onClick={()=>setThreeD(!threeD)}>3D</button>}</div></div>

  </div>
  {lens!=='satellite'&&<aside className="phl-results glass" aria-label={`${titles[lens]} results`}>
   {lens==='vegetation'?<VegetationPanel v={panel} onDistrict={chooseDistrict} onExample={showExample} onData={onData}/>
   :bld?<BuildingPanel b={b} onDistrict={chooseBuildingDistrict} onBuilding={chooseBuilding} onData={onData}/>
   :city?<SolarCityPanel c={c} rt={rt} onDistrict={chooseCityDistrict} onChip={showChip} onData={onData}/>
   :sol?<SolarPanel s={s} onArea={chooseSolarArea} onData={onData}/>
   :<><div className="phl-panel-head"><h2>{titles[lens]}</h2></div><PhiladelphiaResults lens={lens} data={data} error={error} retry={retry} site={site} setSite={setSite} control={(action,center)=>control(action,{center})}/></>}
  </aside>}
 </main>;
}
