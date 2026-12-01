import {useEffect,useRef,useState} from 'react';
import {useMapRequest} from '../ask/store';
import {unionBounds} from '../ask/askModel';
import {useWide} from '../useWide';
import {ArrowLeft,Plus,Minus,Maximize2} from 'lucide-react';
import {lenses,type Lens} from '../data';
import type {Back} from '../Workspace';
import {usePhiladelphia} from './data';
import ResearchMap,{type MapCommand} from './ResearchMap';
import {useVegetation,VegetationPanel,VegetationLegend,DistrictTooltip,boundsOf,type Example} from './Vegetation';
import type {Geometry} from 'geojson';
import {useSolarFootprints,solarFootprintBase} from './solarFootprints';
import {useSolarCity,SolarCityPanel,SolarCityLegend,SolarCityTooltip,cityLayer} from './SolarCity';
import {useSolarRetraining} from './SolarRetrain';
import type {CityHit,CityImagery} from './solarCityMap';
import type {Chip} from './solarCityModel';
import {PhiladelphiaResults} from './Results';
import {useVegetation3d} from './vegetation3d';
import './philadelphia.css';
import {CityLensNav} from '../CityLensNav';
import type {NaipState} from '../cityResearch/naipSource';
/** The archived six-area trial no longer feeds the map: its layers stay empty. */
const NO_TRIAL={base:'',tiles:null,attribution:'',areas:null,roofs:null,showPV:false,showRoofs:false,selected:'',hovered:'',live:false};
const titles:Record<Lens,string>={satellite:'Philadelphia research',vegetation:'Vegetation & tree canopy',solar:'Rooftop solar research'};

// The results panel is docked beside the map for every lens; there is no
// separate summary bar or launcher, so each value appears in one place.
export default function PhiladelphiaWorkspace({lens,back,onData,view3d=false}:{lens:Lens;back:Back;onData:()=>void;view3d?:boolean}){
 const opacity=80,wide=useWide();
 const [zoomed,setZoomed]=useState(false),[cityImagery,setCityImagery]=useState<CityImagery>('off'),[naipState,setNaipState]=useState<NaipState>('off');
 // Roof polygons wait until the solar map is close enough to draw them and the roof layer is on.
 // The citywide export leads the solar lens; without it the six-area trial, then the earlier development panel, remain.
 const c=useSolarCity(lens==='solar',lens==='solar',lens==='solar'&&zoomed);
 const city=lens==='solar'&&!c.missing;
 const rt=useSolarRetraining(city,city&&c.tab==='model');
 // Roof outlines are a small geometry-only solar source.
 const {data,error,retry}=usePhiladelphia(lens==='solar'&&c.missing),v=useVegetation(lens==='vegetation'||lens==='satellite'),footprints=useSolarFootprints(city);
 const [site,setSite]=useState('phl_04'),[command,setCommand]=useState<MapCommand>({id:0,action:'reset'});
 // The vegetation lens has a schematic 3D pilot; its data loads the first time 3D is opened.
 // #/city/philadelphia/vegetation/3d opens straight in 3D (the homepage tour links there); the address follows the view.
 const [threeD,setThreeD]=useState(view3d&&lens==='vegetation'),v3=useVegetation3d(lens==='vegetation'&&threeD);
 useEffect(()=>{if(lens!=='vegetation'||!location.hash.startsWith('#/city/philadelphia/vegetation'))return;const [path,query]=location.hash.split('?'),want=`#/city/philadelphia/vegetation${threeD?'/3d':''}`;if(path!==want)history.replaceState(history.state,'',want+(query?`?${query}`:''))},[threeD,lens]);
 // One map serves every lens, so a lens change returns to the whole city in 2D.
 const [shownLens,setShownLens]=useState(lens);
 if(shownLens!==lens){setShownLens(lens);setThreeD(false);v.setPixels(false);c.setDistrict('');c.setCell('');c.setBuilding(null);setCommand(c=>({id:c.id+1,action:'reset'}))}
 const control=(action:string,extra:Omit<MapCommand,'id'|'action'>={})=>{setCommand(c=>({id:c.id+1,action,...extra}))};
 const districtBounds=(id:string)=>{const f=v.districts?.features.find(x=>x.properties.id===id);return f?boundsOf(f.geometry):undefined};
 // Selecting a district highlights it in place; only the flat pixel view moves the camera to it.
 const chooseDistrict=(id:string)=>{v.setSelected(id);const bounds=id&&districtBounds(id);if(v.pixels&&!threeD&&bounds)control('area',{bounds,zoom:14.5})};
 // Pixels are only legible close up: open them on the chosen district, or Center City. The pixel view and examples are flat maps.
 const setPixels=(on:boolean)=>{setThreeD(false);v.setPixels(on);const bounds=districtBounds(v.selected||'CTR');on&&bounds?control('area',{bounds,zoom:14.5}):control('reset')};
 const changeSource:typeof v.changeSource=s=>{if(v.pixels&&s!=='model'&&!threeD)control('reset');v.changeSource(s)};
 const showExample=(x:Example)=>{setThreeD(false);v.setMetric('vegetation');v.changeSource('model');v.setPixels(true);control('point',{center:x.center,zoom:16})};
 // Leaving 3D returns to the flat citywide district map.
 const toggle3d=()=>{if(threeD){setThreeD(false);control('reset')}else setThreeD(true)};
 const panel={...v,setPixels,changeSource};
 // Ask Atlas map actions (and addresses such as #/city/philadelphia/vegetation?metric=tree&districts=…) set the metric, select a single
 // district and frame the requested districts, once the districts have loaded. Each request applies once.
 const mapReq=useMapRequest('philadelphia',lens==='solar'?'solar':'vegetation'),appliedReq=useRef(0);
 useEffect(()=>{if(!mapReq||appliedReq.current===mapReq.n)return;const ids=mapReq.districtIds;
  // Ask Atlas answers use the atlas's U-Net values, so the map opens on the U-Net layer to show the same numbers.
  if(lens==='vegetation'&&v.districts){appliedReq.current=mapReq.n;setThreeD(false);v.changeSource('model');
   if(mapReq.metric==='vegetation'||mapReq.metric==='tree'||mapReq.metric==='low_vegetation')v.setMetric(mapReq.metric);
   v.setSelected(ids.length===1?ids[0]:'');const b=mapReq.bounds??unionBounds(ids.map(districtBounds));if(b)control('area',{bounds:b,zoom:14})}
  else if(lens==='solar'&&city&&c.areas){appliedReq.current=mapReq.n;
   if(ids.length===1)chooseCityDistrict(ids[0]);else{const b=mapReq.bounds??unionBounds(ids.map(id=>{const f=c.areas?.features.find(x=>x.properties.id===id);return f?boundsOf(f.geometry as Geometry):undefined}));if(b)control('area',{bounds:b,zoom:14})}}
 },[mapReq,lens,v.districts,c.areas,city]);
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
 // The six-area trial and the v1/v2 maps are archived outside the site; without the current map the solar lens keeps the small early-development panel.
 // The legend sits under the panel's map selector. Below 1000px the solar legend stays on the map above the lens rail; the vegetation legend
 // (whose 3D note is long) stays in the panel at every width, so it never covers the map.
 const legend=lens==='vegetation'&&v.districts?<VegetationLegend v={v} pilot={threeD?{summary:v3.summary,error:v3.error}:null} naipShown={naipState==='ready'}/>:city&&c.summary?<SolarCityLegend c={c} zoomed={zoomed} imagery={cityImagery} rt={rt}/>:null;
 const inPanel=wide||lens==='vegetation',panelLegend=inPanel?legend:null;
 return <main className={`workspace phl-workspace lens-${lens}`} style={{'--lens-color':lenses[lens].color} as React.CSSProperties}>
  <div className="phl-stage">
   <ResearchMap lens={lens} opacity={opacity} satellite command={command} onSite={setSite}
    districts={v.districts} districtFill={v.fill} pixels={v.pixels} tileBounds={v.summary?.tile_bounds??null} naip={v.imagery} onNaipState={setNaipState} veg3d={{on:threeD,summary:v3.summary}}
    selected={v.selected} hovered={v.hovered} onHover={v.setHovered} onDistrict={chooseDistrict}
    footprints={{base:solarFootprintBase,tiles:footprints}} onZoomBand={setZoomed}
    solar={NO_TRIAL} onSolarArea={()=>{}} onSolarHover={()=>{}}
    solarCity={cityLayer(c,city)} onCityPick={pickCity} onCityHover={c.setHovered} onCityImagery={setCityImagery}
    tooltip={(properties,kind)=>kind==='city'?<SolarCityTooltip c={c} hit={{kind:properties.__hit as NonNullable<CityHit>['kind'],properties}}/>:<DistrictTooltip v={v} properties={properties}/>}/>
   <div className="workspace-vignette"/>
   <div className="workspace-heading"><a href={back.href} className="back-link"><ArrowLeft size={16}/>{back.label}</a><h1>Philadelphia</h1></div>
   {!inPanel&&legend}
   <CityLensNav city="philadelphia" lens={lens}/>
   <div className="map-control-stack">{lens==='vegetation'&&<button className="map-north map-dimension" aria-pressed={threeD} aria-label={threeD?'Return to the 2D map':'Show the 3D vegetation pilot'} title={threeD?'2D map':'3D vegetation pilot'} onClick={toggle3d}><b>{threeD?'2D':'3D'}</b></button>}<button className="map-north" aria-label="Reset map to north" onClick={()=>control('north')}><span>N</span><svg viewBox="0 0 22 30" aria-hidden="true"><path d="m11 2 8 24-8-5-8 5Z" fill="none" stroke="currentColor"/><path d="m11 2 0 19-8 5Z" fill="currentColor"/></svg></button><div className="map-tools glass"><button aria-label="Zoom in" onClick={()=>control('in')}><Plus size={20}/></button><button aria-label="Zoom out" onClick={()=>control('out')}><Minus size={20}/></button><button aria-label="Reset map view" onClick={()=>control('reset')}><Maximize2 size={18}/></button></div></div>

  </div>
  {lens!=='satellite'&&<aside className="phl-results glass" aria-label={`${titles[lens]} results`}>
   {lens==='vegetation'?<VegetationPanel v={panel} legend={panelLegend} onDistrict={chooseDistrict} onExample={showExample} onData={onData}/>
   :city?<SolarCityPanel c={c} rt={rt} legend={panelLegend} onDistrict={chooseCityDistrict} onChip={showChip} onData={onData}/>
   :<><div className="phl-panel-head"><h2>{titles[lens]}</h2></div><PhiladelphiaResults lens={lens} data={data} error={error} retry={retry} site={site} setSite={setSite} control={(action,center)=>control(action,{center})}/></>}
  </aside>}
 </main>;
}
