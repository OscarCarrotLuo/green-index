import {useEffect,useRef,useState} from 'react';
import {useMapRequest} from '../ask/store';
import {unionBounds} from '../ask/askModel';
import {ArrowLeft,Plus,Minus,Maximize2} from 'lucide-react';
import type {Geometry} from 'geojson';
import {lenses,type City,type Lens} from '../data';
import type {Back} from '../Workspace';
import {CityLensNav} from '../CityLensNav';
import {useWide} from '../useWide';
import {boundsOf,Veg3dLegend} from '../philadelphia/Vegetation';
import {useVegetation3d} from '../philadelphia/vegetation3d';
import {solarState} from '../solarAvailability';
import {usePrelimSolar,PrelimSolarPanel} from './PrelimSolarPanel';
import {prelimFrame,type PrelimScene} from './preliminarySolar';
import type {CityHit,SolarCityLayer} from '../philadelphia/solarCityMap';
import CityResearchMap,{type MapCommand,type VegLayer} from './ResearchMap';
import type {NaipState} from './naipSource';
import {useVegetationExport,useSolarExport} from './data';
import {ProgressPanel,VegetationPanel,VegetationLegend,AreaTooltip,SolarPanel,SolarLegend,SolarTooltip} from './Panels';
import {frameBounds,targetImagery,imageryTileSize,imageryZoom,type Research,type VegExample} from './model';
import '../philadelphia/philadelphia.css';
import './cityResearch.css';

const titles:Record<Lens,string>={satellite:'Research',vegetation:'Vegetation & tree canopy',solar:'Rooftop solar research'};

// A five-city research map: Philadelphia's frame (title, docked panel, vegetation legend always in the panel, solar legend in the panel on desktop and on the map below 1000px,
// lens rail and map tools on one baseline), driven by research.json. A component shows citywide values only once complete.
export default function CityResearchWorkspace({city,research,lens,back,onData}:{city:City;research:Research;lens:Lens;back:Back;onData:()=>void}){
 const wide=useWide(),[naipState,setNaipState]=useState<NaipState>('off'),[zoomed,setZoomed]=useState(false),[sourceImagery,setSourceImagery]=useState(false),[command,setCommand]=useState<MapCommand>({id:0,action:'reset'});
 const vc=research.components.vegetation,sc=research.components.solar;
 const v=useVegetationExport(city.id,vc,lens==='vegetation');
 const s=useSolarExport(city.id,sc,lens==='solar'&&solarState(city.id)!=='preliminary',zoomed);
 // A preliminary solar product (NYC, LA, Chicago) replaces the citywide export on the solar lens; it has no coverage value.
 const prelimOn=solarState(city.id)==='preliminary',pre=usePrelimSolar(city.id,prelimOn&&lens==='solar'),[scene,setScene]=useState<PrelimScene|null>(null),[shown,setShown]=useState<string[]>([]);
 const control=(action:string,extra:Omit<MapCommand,'id'|'action'>={})=>setCommand(c=>({id:c.id+1,action,...extra}));
 // Schematic 3D vegetation, as on Philadelphia's page: its small view file loads the first time 3D opens.
 const [threeD,setThreeD]=useState(false),v3=useVegetation3d(lens==='vegetation'&&threeD,city.id);
 // A lens change returns to the whole city with nothing selected.
 const [shownLens,setShownLens]=useState(lens);
 if(shownLens!==lens){setShownLens(lens);setThreeD(false);setScene(null);v.setPixels(false);v.setSelected('');s.setArea('');s.setCell('');setCommand(c=>({id:c.id+1,action:'reset'}))}
 const areaBounds=(id:string)=>{const f=v.areas?.features.find(x=>x.properties.id===id);return f?boundsOf(f.geometry):undefined};
 // Selecting a district highlights it in place; in the pixel view the camera moves to it.
 const chooseArea=(id:string)=>{v.setSelected(id);const b=id&&v.pixels&&!threeD?areaBounds(id):undefined;if(b)control('area',{bounds:b,zoom:15})};
 const showExample=(x:VegExample)=>{setThreeD(false);v.setMetric('vegetation');v.setPixels(true);control('point',{center:x.center,zoom:16})};
 // Leaving 3D returns to the flat citywide district map; the pixel view is a flat map too.
 const toggle3d=()=>{if(threeD){setThreeD(false);control('reset')}else{v.setPixels(false);setThreeD(true)}};
 const setPixels:typeof v.setPixels=on=>{if(threeD){setThreeD(false);if(!on)control('reset')}v.setPixels(on)};
 const panelV={...v,setPixels};
 // Ask Atlas map actions (and addresses such as #/city/<id>/vegetation?metric=tree&districts=…) set the metric, select a single district and
 // frame the requested districts, once the export has loaded. Each request applies once.
 const mapReq=useMapRequest(city.id,lens==='solar'?'solar':'vegetation'),appliedReq=useRef(0);
 useEffect(()=>{if(!mapReq||appliedReq.current===mapReq.n)return;const ids=mapReq.districtIds;
  if(lens==='vegetation'&&v.summary){appliedReq.current=mapReq.n;setThreeD(false);
   if(mapReq.metric==='vegetation'||mapReq.metric==='tree'||mapReq.metric==='low_vegetation')v.setMetric(mapReq.metric);
   v.setSelected(ids.length===1?ids[0]:'');const b=mapReq.bounds??unionBounds(ids.map(areaBounds));if(b)control('area',{bounds:b,zoom:14})}
  else if(lens==='solar'&&s.summary){appliedReq.current=mapReq.n;
   if(ids.length===1&&s.areas)chooseSolarArea(ids[0]);else{const b=mapReq.bounds??unionBounds(ids.map(id=>{const f=s.areas?.features.find(x=>x.properties.id===id);return f?boundsOf(f.geometry as Geometry):undefined}));if(b)control('area',{bounds:b,zoom:14})}}
 },[mapReq,lens,v.summary,v.areas,s.summary,s.areas]);
 const chooseSolarArea=(id:string)=>{s.setArea(id);s.setCell('');const f=s.areas?.features.find(x=>x.properties.id===id);if(f)control('area',{bounds:boundsOf(f.geometry as Geometry),zoom:14});else control('reset')};
 // Opening the preliminary product frames it (its own map bounds, else its samples); a sample flies to its place.
 const framePrelim=()=>{const b=pre.data&&prelimFrame(pre.data);if(pre.data?.map.center&&pre.data.map.zoom!=null&&!b)control('point',{center:pre.data.map.center,zoom:pre.data.map.zoom});else if(b)control('area',{bounds:[[b[0],b[1]],[b[2],b[3]]],zoom:17});else control('reset')};
 const chooseScene=(x:PrelimScene|null)=>{setScene(x);if(x)control('area',{bounds:[[x.bounds[0],x.bounds[1]],[x.bounds[2],x.bounds[3]]],zoom:18})};
 const framed=useRef('');useEffect(()=>{if(lens==='solar'&&pre.data&&framed.current!==city.id){framed.current=city.id;framePrelim()}if(lens!=='solar')framed.current=''},[lens,pre.data]);
 const pickSolar=(hit:CityHit)=>{if(!hit){s.setArea('');s.setCell('');return}const id=String(hit.properties.id);
  if(hit.kind==='area'){s.setArea(s.area===id?'':id);return}if(hit.kind==='cell'){s.setCell(s.cell===id?'':id)}};
 // A complete export is live once its summary loads; districts are optional (a tract-era export shows citywide values with pixels or grid blocks).
 const vegLive=lens==='vegetation'&&!!v.summary,solarLive=lens==='solar'&&!!s.summary;
 const vegLayer:VegLayer={live:vegLive,tracts:vegLive?v.areas:null,fill:v.scale?.fill??null,pixels:v.pixels,selected:v.selected,hovered:v.hovered,
  tiles:v.summary&&v.tileUrl?{url:v.tileUrl,minzoom:v.summary.tiles.minzoom,maxzoom:v.summary.tiles.maxzoom,bounds:v.summary.tiles.bounds}:null,
  attribution:v.summary?(v.summary.imagery||!v.summary.period?'U-Net classes':`U-Net classes, ${v.summary.period} NAIP`):'',
  // The NAIP mosaic inference read, beneath classes and districts, so the prediction sits on its own source year.
  imagery:v.summary?.imagery?{...v.summary.imagery,bounds:v.summary.tiles.bounds}:null};
 // On a hosted page a local-preview imagery service is not drawn: the solar results stay on the current context imagery, labelled as such.
 const sourceTiles=s.summary?targetImagery(s.summary):null;
 const solarLayer:SolarCityLayer={live:solarLive,imagery:sourceTiles,imageryZoom:s.summary&&sourceTiles?imageryZoom(s.summary):null,imageryTileSize:s.summary?imageryTileSize(s.summary):undefined,
  bounds:s.summary?.tiles.bounds??null,attribution:s.summary?.imagery.label??'',areas:s.areas,grid:s.grid,points:s.points,detections:s.detections,unit:s.unit,
  areaFill:s.areaScale.fill,gridFill:s.gridScale?.fill??null,selected:s.unit==='grid'?s.cell:s.area,hovered:s.hovered,building:''};
 const legend=vegLive?(threeD?<Veg3dLegend pilot={v3}/>:<VegetationLegend v={v} naipShown={naipState==='ready'}/>):solarLive?<SolarLegend s={s} zoomed={zoomed} source={sourceImagery} sourceAvailable={!!sourceTiles} inPanel={wide}/>:null,inPanel=wide||lens==='vegetation',panelLegend=inPanel?legend:null;
 return <main className={`workspace phl-workspace research-city lens-${lens}`} style={{'--lens-color':lenses[lens].color} as React.CSSProperties}>
  <div className="phl-stage">
   <CityResearchMap name={city.name} bounds={frameBounds(research)} lens={lens} command={command}
    veg={vegLayer} veg3d={{on:threeD,summary:v3.summary}} prelim={prelimOn&&pre.data?{data:pre.data,base:pre.base,scene,shown}:null} onTract={chooseArea} onTractHover={v.setHovered}
    solar={solarLayer} supplemental={s.supplemental} markersClose={!!s.summary&&!s.summary.pv_outlines&&!s.summary.pv_geometry} smallMarkers={!!s.summary} geometry={lens==='solar'?s.geometry:null} onSolarPick={pickSolar} onSolarHover={s.setHovered} onZoomBand={(close,source)=>{setZoomed(close);setSourceImagery(source)}} onNaipState={setNaipState}
    tooltip={(properties,kind)=>kind==='tract'?<AreaTooltip v={v} properties={properties}/>:kind==='prelim'?<PrelimTooltip properties={properties} layers={pre.data?.layers??[]}/>:<SolarTooltip s={s} properties={properties}/>}/>
   <div className="workspace-vignette"/>
   <div className="workspace-heading"><a href={back.href} className="back-link"><ArrowLeft size={16}/>{back.label}</a><h1>{city.name}</h1><p>{research.scope}</p></div>
   {!inPanel&&legend}
   <CityLensNav city={city.id} lens={lens}/>
   <div className="map-control-stack">{vegLive&&<button className="map-north map-dimension" aria-pressed={threeD} aria-label={threeD?'Return to the 2D map':'Show the 3D vegetation view'} title={threeD?'2D map':'3D vegetation view'} onClick={toggle3d}><b>{threeD?'2D':'3D'}</b></button>}<button className="map-north" aria-label="Reset map to north" onClick={()=>control('north')}><span>N</span><svg viewBox="0 0 22 30" aria-hidden="true"><path d="m11 2 8 24-8-5-8 5Z" fill="none" stroke="currentColor"/><path d="m11 2 0 19-8 5Z" fill="currentColor"/></svg></button><div className="map-tools glass"><button aria-label="Zoom in" onClick={()=>control('in')}><Plus size={20}/></button><button aria-label="Zoom out" onClick={()=>control('out')}><Minus size={20}/></button><button aria-label="Reset map view" onClick={()=>control('reset')}><Maximize2 size={18}/></button></div></div>
  </div>
  {lens!=='satellite'&&<aside className="phl-results glass" aria-label={`${city.name} ${titles[lens].toLowerCase()} results`}>
   {lens==='vegetation'?(vc.status==='complete'?<VegetationPanel v={panelV} legend={panelLegend} onArea={chooseArea} onExample={showExample} onData={onData}/>:<ProgressPanel kind="vegetation" c={vc}/>)
   :prelimOn?<PrelimSolarPanel p={pre.data} base={pre.base} error={pre.error} scene={scene} onScene={chooseScene} onFrame={framePrelim} shown={shown} onShown={(id,on)=>setShown(s=>on?[...s,id]:s.filter(x=>x!==id))}/>
   :(sc.status==='complete'?<SolarPanel s={s} legend={panelLegend} onArea={chooseSolarArea} onData={onData}/>:<ProgressPanel kind="solar" c={sc}/>)}
  </aside>}
 </main>;
}

/** A preliminary feature names its layer and, when published, its own name and area; never a coverage share. */
function PrelimTooltip({properties,layers}:{properties:Record<string,unknown>;layers:{id:string;label:string;meaning:string}[]}){
 const l=layers.find(x=>x.id===properties.__layer),name=properties.name??properties.label??properties.site_id??properties.site??properties.id;
 const num=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&v.trim()!==''&&Number.isFinite(Number(v))?Number(v):null;
 // Counts are native model-flagged pixels (a candidate group's `n`, a district's raw count, a site's predicted pixels); areas only when published.
 const px=[properties.n,properties.raw_candidate_pixels,properties.predicted_pixels,properties.candidate_pixels,properties.predicted_rooftop_pixels].map(num).find(v=>v!=null);
 const area=[properties.pv_m2,properties.area_m2,properties.predicted_m2].map(num).find(v=>v!=null),obs=num(properties.source_observed_pct);
 return <><b>{l?.label??'Preliminary solar'}</b>{name!=null&&<span>{String(name)}</span>}{px!=null&&<strong>{px.toLocaleString('en-US')}<small> flagged pixels</small></strong>}{area!=null&&<em>{area.toLocaleString('en-US',{maximumFractionDigits:1})} m²</em>}{obs!=null&&<em>Imagery observed {obs.toFixed(2)}%</em>}{l?.meaning&&<em>{l.meaning}</em>}</>;
}
