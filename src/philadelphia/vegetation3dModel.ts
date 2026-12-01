// Pure helpers for the schematic 3D vegetation view (no asset paths, network or map state).
export const VEG3D_COLORS={tree:'#4f9a5e',low:'#afc76b',building:'#e3e7ec'} as const;
type RGB=[number,number,number];
type Box=[number,number,number,number];
/** Buildings under the trees: Philadelphia's own height tiles, or OpenStreetMap context for the other study areas. */
export type Veg3dBuildings={kind:'local';tiles:string;layer:string;minzoom:number;maxzoom:number;attribution:string}|{kind:'osm';attribution:string};
export type Veg3dSummary={name:string;center:[number,number];bbox:Box;view:{zoom:number;pitch:number;bearing:number};
 buildings:Veg3dBuildings;classes:{tiles:string;zoom:number;tree:RGB};
 heights:{buildings:string;tree:string;low:string}};
/** Philadelphia's 3D opens tilted over University City and the Parkway. */
export const PILOT_VIEW={zoom:15.2,pitch:58,bearing:-28} as const;

const isNum=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const isBox=(b:unknown):b is Box=>Array.isArray(b)&&b.length===4&&b.every(isNum)&&b[0]<b[2]&&b[1]<b[3]&&b[0]>=-180&&b[2]<=180&&b[1]>=-90&&b[3]<=90;
const template=(v:unknown,folder:string,ext:string)=>typeof v==='string'&&v===`data/philadelphia/${folder}/{z}/{x}/{y}.${ext}`?v:null;
const zoom=(v:unknown)=>isNum(v)&&Number.isInteger(v)&&v>=0&&v<=22;
const rgb=(v:unknown):v is RGB=>Array.isArray(v)&&v.length===3&&v.every(x=>isNum(x)&&x>=0&&x<=255);
const centreIn=(c:unknown,b:Box):c is [number,number]=>Array.isArray(c)&&c.length===2&&c.every(isNum)&&c[0]>=b[0]&&c[0]<=b[2]&&c[1]>=b[1]&&c[1]<=b[3];

/** Accept only a well-formed summary whose tile templates are the expected local folders; `resolve` turns them into served paths. */
export function parseVeg3d(raw:unknown,resolve:(path:string)=>string=p=>p):Veg3dSummary|null{
 if(!raw||typeof raw!=='object')return null;
 const r=raw as Record<string,unknown>,b=r.buildings as Record<string,unknown>|undefined,c=r.classes as Record<string,unknown>|undefined,h=r.heights as Record<string,unknown>|undefined;
 if(!isBox(r.bbox)||!centreIn(r.center,r.bbox))return null;
 const bt=template(b?.tiles,'vegetation-3d/buildings','pbf'),ct=template(c?.tiles,'vegetation-2d/tiles','png');
 if(!bt||!ct||typeof b?.layer!=='string'||!zoom(b.minzoom)||!zoom(b.maxzoom)||(b.minzoom as number)>(b.maxzoom as number)||!zoom(c?.zoom))return null;
 const tree=c?.tree_rgb;if(!rgb(tree))return null;
 const text=(k:string)=>typeof h?.[k]==='string'?h[k] as string:'';
 return {name:typeof r.name==='string'&&r.name?r.name:'Philadelphia',center:r.center,bbox:r.bbox,view:{...PILOT_VIEW},
  buildings:{kind:'local',tiles:resolve(bt),layer:b.layer as string,minzoom:b.minzoom as number,maxzoom:b.maxzoom as number,attribution:'Buildings: City of Philadelphia footprints and heights'},
  classes:{tiles:resolve(ct),zoom:c!.zoom as number,tree},heights:{buildings:text('buildings'),tree:text('tree'),low:text('low')}};
}

/** Another study area's 3D view file (public/data/<city>/vegetation-3d.json, written by scripts/build-vegetation-3d-views.py):
 *  its own published class tiles, its city box, a starting local view, and OpenStreetMap buildings as context. */
export function parseCityVeg3d(raw:unknown,city:string,resolve:(path:string)=>string=p=>p):Veg3dSummary|null{
 if(!raw||typeof raw!=='object')return null;
 const r=raw as Record<string,unknown>,c=r.classes as Record<string,unknown>|undefined,v=r.view as Record<string,unknown>|undefined,h=r.heights as Record<string,unknown>|undefined,b=r.buildings as Record<string,unknown>|undefined;
 if(r.schema!=='vegetation-3d-view-v1'||r.city!==city||!isBox(r.bbox)||!centreIn(r.center,r.bbox))return null;
 if(c?.tiles!==`data/${city}/vegetation-districts-v1/tiles/{z}/{x}/{y}.png`||!zoom(c.zoom)||!rgb(c.tree_rgb))return null;
 if(!v||!isNum(v.zoom)||v.zoom<14||v.zoom>19||!isNum(v.pitch)||v.pitch<0||v.pitch>75||!isNum(v.bearing))return null;
 if(b?.source!=='openstreetmap')return null;
 const text=(k:string)=>typeof h?.[k]==='string'?h[k] as string:'';
 return {name:typeof r.name==='string'&&r.name?r.name:city,center:r.center,bbox:r.bbox,view:{zoom:v.zoom,pitch:v.pitch,bearing:v.bearing},
  buildings:{kind:'osm',attribution:'Buildings: © OpenStreetMap contributors · OpenFreeMap'},
  classes:{tiles:resolve(c.tiles),zoom:c.zoom as number,tree:c.tree_rgb},heights:{buildings:text('buildings'),tree:text('tree'),low:text('low')}};
}

/** An absolute tile template resolved against `base`. `new URL` alone percent-encodes the {z}/{x}/{y} placeholders, and MapLibre would then never
 *  fill them in (no tile would load); the placeholders are restored after resolving. */
export const absoluteTemplate=(path:string,base:string)=>new URL(path,base).href.replace(/%7B/gi,'{').replace(/%7D/gi,'}');

/** Instances drawn at once. Close tiles keep every tree; the outer ring is thinned evenly so the total stays within the budget. */
export const TREE_BUDGET=60000;
export function thinTrees(near:Float64Array[],far:Float64Array[],budget=TREE_BUDGET):Float64Array{
 const count=(a:Float64Array[])=>a.reduce((s,p)=>s+p.length/4,0),n=count(near),f=count(far);
 const nearStride=n>budget?Math.ceil(n/budget):1,left=Math.max(0,budget-Math.ceil(n/nearStride)),farStride=f<=left?1:left?Math.ceil(f/left):0;
 const parts:[Float64Array,number][]=[...near.map(p=>[p,nearStride] as [Float64Array,number]),...(farStride?far.map(p=>[p,farStride] as [Float64Array,number]):[])];
 const total=parts.reduce((s,[p,k])=>s+Math.ceil(p.length/4/k),0),out=new Float64Array(total*4);
 let o=0;for(const [p,k] of parts){if(k===1){out.set(p,o);o+=p.length;continue}for(let i=0;i<p.length;i+=4*k){out.set(p.subarray(i,i+4),o);o+=4}}
 return out;
}

/** True when the view is already over the area and close enough to stay put while tilting. */
export function nearPilot(center:{lng:number;lat:number},zoom:number,bbox:[number,number,number,number]){
 const [w,s,e,n]=bbox;return zoom>=14.5&&center.lng>=w&&center.lng<=e&&center.lat>=s&&center.lat<=n;
}

/** Schematic crown radius and total height (m) from the distance to the canopy edge (m). */
export function crown(d:number){return {r:Math.min(6,Math.max(2.2,1.8+.45*d)),h:Math.min(18,Math.max(6,5.5+.8*d))}}

/** Two-pass chamfer distance (in pixels) from each tree pixel to the nearest non-tree pixel inside the tile; tile edges are not treated as canopy edges. */
function edgeDistance(mask:Uint8Array,size:number){
 const INF=1e9,d=new Float32Array(size*size);for(let i=0;i<d.length;i++)d[i]=mask[i]?INF:0;
 const a=1,b=Math.SQRT2;
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){const i=y*size+x;if(!mask[i])continue;let v=d[i];
  if(x>0)v=Math.min(v,d[i-1]+a);if(y>0){v=Math.min(v,d[i-size]+a);if(x>0)v=Math.min(v,d[i-size-1]+b);if(x<size-1)v=Math.min(v,d[i-size+1]+b)}d[i]=v}
 for(let y=size-1;y>=0;y--)for(let x=size-1;x>=0;x--){const i=y*size+x;if(!mask[i])continue;let v=d[i];
  if(x<size-1)v=Math.min(v,d[i+1]+a);if(y<size-1){v=Math.min(v,d[i+size]+a);if(x<size-1)v=Math.min(v,d[i+size+1]+b);if(x>0)v=Math.min(v,d[i+size-1]+b)}d[i]=v}
 // A tile with no non-tree pixel at all has no measurable edge: treat it as deep canopy.
 for(let i=0;i<d.length;i++)if(d[i]>=INF)d[i]=size;
 return d;
}

/** Ground metres per pixel of a web-mercator tile row at this latitude. */
export function pixelMetres(z:number,tileY:number,size=256){
 const n=Math.PI-2*Math.PI*(tileY+.5)/2**z,lat=Math.atan(Math.sinh(n));
 return 40075016.686*Math.cos(lat)/2**z/size;
}

/**
 * Place schematic trees in one class tile: one tree per 2×2-pixel cell with at least two canopy pixels (at the canopy centroid of the cell),
 * plus one small tree for an isolated single canopy pixel. Returns [mercX, mercY, crownRadius m, height m] per tree.
 */
export function treesFromTile(rgba:ArrayLike<number>,size:number,x:number,y:number,z:number,tree:RGB,tolerance=8):Float64Array{
 const mask=new Uint8Array(size*size);
 for(let i=0;i<size*size;i++){const o=i*4;mask[i]=rgba[o+3]>0&&Math.abs(rgba[o]-tree[0])<=tolerance&&Math.abs(rgba[o+1]-tree[1])<=tolerance&&Math.abs(rgba[o+2]-tree[2])<=tolerance?1:0}
 const dist=edgeDistance(mask,size),px=pixelMetres(z,y,size),scale=2**z,out:number[]=[];
 const at=(cx:number,cy:number)=>cx>=0&&cy>=0&&cx<size&&cy<size?mask[cy*size+cx]:0;
 for(let cy=0;cy<size;cy+=2)for(let cx=0;cx<size;cx+=2){
  let k=0,sx=0,sy=0,dmax=0;
  for(let j=0;j<2;j++)for(let i=0;i<2;i++){const X=cx+i,Y=cy+j;if(at(X,Y)){k++;sx+=X+.5;sy+=Y+.5;dmax=Math.max(dmax,dist[Y*size+X])}}
  if(!k)continue;
  let r:number,h:number;
  if(k>=2)({r,h}=crown(dmax*px));
  else{let near=0;const X=sx-.5,Y=sy-.5;for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)near+=at(X+i,Y+j);if(near>1)continue;r=2;h=6.5}
  out.push((x+sx/k/size)/scale,(y+sy/k/size)/scale,r,h);
 }
 return Float64Array.from(out);
}

/** Tile coordinates at zoom z within `radius` tiles of a mercator point, nearest first. */
export function tilesNear(mx:number,my:number,z:number,radius:number):[number,number][]{
 const n=2**z,tx=Math.floor(mx*n),ty=Math.floor(my*n),out:[number,number,number][]=[];
 for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){const x=tx+dx,y=ty+dy;if(x>=0&&y>=0&&x<n&&y<n)out.push([x,y,dx*dx+dy*dy])}
 return out.sort((a,b)=>a[2]-b[2]).map(([x,y])=>[x,y]);
}

/** Column-major 4×4 product a·b (the gl-matrix convention MapLibre uses). */
export function mul4(a:ArrayLike<number>,b:ArrayLike<number>):Float64Array{
 const o=new Float64Array(16);
 for(let c=0;c<4;c++)for(let r=0;r<4;r++){let s=0;for(let k=0;k<4;k++)s+=a[k*4+r]*b[c*4+k];o[c*4+r]=s}
 return o;
}
