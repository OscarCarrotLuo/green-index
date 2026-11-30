import maplibregl,{type Map,type CustomLayerInterface,type CustomRenderMethodInput} from 'maplibre-gl';
import {mul4} from './vegetation3dModel';
/** Trees as [mercX, mercY, crown radius m, height m], four numbers per tree. */
export type TreeData=Float64Array;

// Schematic trees for the 3D vegetation pilot: each tree is a rounded crown on a short trunk,
// drawn with GPU instancing so tens of thousands stay cheap. Crowns share the map's depth buffer,
// so buildings and trees hide each other correctly.

/** A unit icosphere (one subdivision: 42 vertices, 80 faces); its positions double as normals. */
function icosphere(){
 const t=(1+Math.sqrt(5))/2,v:number[][]=[[-1,t,0],[1,t,0],[-1,-t,0],[1,-t,0],[0,-1,t],[0,1,t],[0,-1,-t],[0,1,-t],[t,0,-1],[t,0,1],[-t,0,-1],[-t,0,1]].map(p=>{const l=Math.hypot(...p);return p.map(x=>x/l)});
 let f=[[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
 const mid=new globalThis.Map<string,number>(),half=(a:number,b:number)=>{const k=a<b?`${a}_${b}`:`${b}_${a}`;let i=mid.get(k);if(i==null){const p=v[a].map((x,j)=>(x+v[b][j])/2),l=Math.hypot(...p);i=v.push(p.map(x=>x/l))-1;mid.set(k,i)}return i};
 f=f.flatMap(([a,b,c])=>{const ab=half(a,b),bc=half(b,c),ca=half(c,a);return [[a,ab,ca],[b,bc,ab],[c,ca,bc],[ab,bc,ca]]});
 return {pos:new Float32Array(v.flat()),nrm:new Float32Array(v.flat()),idx:new Uint16Array(f.flat())};
}
/** A unit hexagonal prism from z 0 to 1 with flat side normals (no caps: the base sits on the ground, the top inside the crown). */
function trunk(){
 const pos:number[]=[],nrm:number[]=[],idx:number[]=[];
 for(let i=0;i<6;i++){const a=i/6*Math.PI*2,b=(i+1)/6*Math.PI*2,m=(a+b)/2,[ax,ay,bx,by]=[Math.cos(a),Math.sin(a),Math.cos(b),Math.sin(b)],o=pos.length/3;
  pos.push(ax,ay,0,bx,by,0,bx,by,1,ax,ay,1);for(let k=0;k<4;k++)nrm.push(Math.cos(m),Math.sin(m),0);idx.push(o,o+1,o+2,o,o+2,o+3)}
 return {pos:new Float32Array(pos),nrm:new Float32Array(nrm),idx:new Uint16Array(idx)};
}

const VS=`#version 300 es
layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 a_nrm;
layout(location=2) in vec4 a_tree; // local x east, y north (m), crown radius (m), total height (m)
uniform mat4 u_matrix;
uniform int u_part; // 0 crown, 1 trunk
out vec3 v_color;
void main(){
 float h=a_tree.w,r=a_tree.z,trunkH=0.34*h,crownV=(h-trunkH)*0.5;
 vec3 p,n;
 if(u_part==0){vec3 s=vec3(r,r,crownV);p=a_pos*s+vec3(a_tree.xy,trunkH+crownV);n=normalize(a_nrm/s);}
 else{float tr=0.16+0.018*h;p=vec3(a_pos.xy*tr,a_pos.z*(trunkH+crownV*0.4))+vec3(a_tree.xy,0.0);n=a_nrm;}
 float k=fract(sin(dot(a_tree.xy,vec2(12.9898,78.233)))*43758.5453);
 vec3 base=u_part==0?mix(vec3(0.19,0.45,0.25),vec3(0.38,0.60,0.30),k):vec3(0.33,0.25,0.18);
 float light=0.42+0.58*max(dot(n,normalize(vec3(-0.4,0.5,0.78))),0.0)+0.12*n.z;
 v_color=base*light;
 gl_Position=u_matrix*vec4(p,1.0);
}`;
const FS=`#version 300 es
precision mediump float;
in vec3 v_color;
uniform float u_alpha;
out vec4 fragColor;
void main(){fragColor=vec4(v_color*u_alpha,u_alpha);}`;

type Part={vao:WebGLVertexArrayObject;count:number};

export class TreeLayer implements CustomLayerInterface{
 readonly type='custom' as const;readonly renderingMode='3d' as const;
 visible=false;
 private map:Map|null=null;private gl:WebGL2RenderingContext|null=null;private program:WebGLProgram|null=null;
 private parts:Part[]=[];private instances:WebGLBuffer|null=null;private buffers:WebGLBuffer[]=[];
 /** Trees currently uploaded for drawing. */
 count=0;
 private origin:{x:number;y:number}|null=null;private metre=1;private pending:TreeData|null=null;
 private loc:{matrix:WebGLUniformLocation|null;part:WebGLUniformLocation|null;alpha:WebGLUniformLocation|null}={matrix:null,part:null,alpha:null};
 constructor(readonly id:string,private alpha=.92){}
 /** Trees can arrive before or after the layer joins the map. */
 setTrees(trees:TreeData){this.pending=trees;if(this.gl)this.upload();this.map?.triggerRepaint()}
 setVisible(on:boolean){if(this.visible!==on){this.visible=on;this.map?.triggerRepaint()}}
 onAdd(map:Map,gl:WebGLRenderingContext|WebGL2RenderingContext){
  this.map=map;
  // MapLibre 5 renders with WebGL2; without it the pilot keeps buildings and grass but draws no trees.
  if(!(typeof WebGL2RenderingContext!=='undefined'&&gl instanceof WebGL2RenderingContext))return;
  this.gl=gl;
  const shader=(type:number,src:string)=>{const s=gl.createShader(type)!;gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s)??'tree shader');return s};
  const vs=shader(gl.VERTEX_SHADER,VS),fs=shader(gl.FRAGMENT_SHADER,FS),p=gl.createProgram()!;gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);
  // Shaders are not needed once the program is linked.
  gl.detachShader(p,vs);gl.detachShader(p,fs);gl.deleteShader(vs);gl.deleteShader(fs);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p)??'tree program');
  this.program=p;this.loc={matrix:gl.getUniformLocation(p,'u_matrix'),part:gl.getUniformLocation(p,'u_part'),alpha:gl.getUniformLocation(p,'u_alpha')};
  this.instances=gl.createBuffer();
  this.parts=[icosphere(),trunk()].map(g=>{
   const vao=gl.createVertexArray()!;gl.bindVertexArray(vao);
   const buf=(data:Float32Array,loc:number)=>{const b=gl.createBuffer()!;this.buffers.push(b);gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,3,gl.FLOAT,false,0,0)};
   buf(g.pos,0);buf(g.nrm,1);
   gl.bindBuffer(gl.ARRAY_BUFFER,this.instances);gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,4,gl.FLOAT,false,0,0);gl.vertexAttribDivisor(2,1);
   const ib=gl.createBuffer()!;this.buffers.push(ib);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,g.idx,gl.STATIC_DRAW);
   gl.bindVertexArray(null);return {vao,count:g.idx.length}});
  if(this.pending)this.upload();
 }
 /** Positions become metres east and north of the first tree, so float32 keeps sub-metre precision across the loaded tiles. */
 private upload(){
  const gl=this.gl,t=this.pending,count=t?t.length/4|0:0;if(!gl||!t)return;
  if(!count){this.count=0;return}
  const o={x:t[0],y:t[1]},m=new maplibregl.MercatorCoordinate(o.x,o.y,0).meterInMercatorCoordinateUnits(),f=new Float32Array(count*4);
  for(let i=0;i<count;i++){f[i*4]=(t[i*4]-o.x)/m;f[i*4+1]=-(t[i*4+1]-o.y)/m;f[i*4+2]=t[i*4+2];f[i*4+3]=t[i*4+3]}
  gl.bindBuffer(gl.ARRAY_BUFFER,this.instances);gl.bufferData(gl.ARRAY_BUFFER,f,gl.DYNAMIC_DRAW);gl.bindBuffer(gl.ARRAY_BUFFER,null);
  this.origin=o;this.metre=m;this.count=count;
 }
 render(glAny:WebGLRenderingContext|WebGL2RenderingContext,options:CustomRenderMethodInput){
  const gl=this.gl;if(!this.visible||!gl||glAny!==gl||!this.program||!this.count||!this.origin)return;
  // Local metres (x east, y north, z up) → mercator units at the origin → clip space, composed in float64.
  // In MapLibre 5, defaultProjectionData.mainMatrix takes mercator [0..1] with z in mercator units; modelViewProjectionMatrix takes world pixels.
  const s=this.metre,local=[s,0,0,0, 0,-s,0,0, 0,0,s,0, this.origin.x,this.origin.y,0,1];
  const matrix=new Float32Array(mul4(options.defaultProjectionData.mainMatrix,local));
  gl.useProgram(this.program);gl.uniformMatrix4fv(this.loc.matrix,false,matrix);gl.uniform1f(this.loc.alpha,this.alpha);
  gl.disable(gl.CULL_FACE);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  this.parts.forEach((p,i)=>{gl.uniform1i(this.loc.part,i);gl.bindVertexArray(p.vao);gl.drawElementsInstanced(gl.TRIANGLES,p.count,gl.UNSIGNED_SHORT,0,this.count)});
  gl.bindVertexArray(null);
 }
 /** Every GPU object this layer made: vertex arrays, the instance buffer, the six vertex and two index buffers, and the program. */
 onRemove(){const gl=this.gl;if(!gl)return;for(const p of this.parts)gl.deleteVertexArray(p.vao);for(const b of this.buffers)gl.deleteBuffer(b);if(this.instances)gl.deleteBuffer(this.instances);if(this.program)gl.deleteProgram(this.program);
  this.parts=[];this.buffers=[];this.instances=null;this.program=null;this.count=0;this.gl=null;this.map=null}
}
