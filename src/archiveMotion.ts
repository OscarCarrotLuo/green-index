// The same orthographic rack is drawn by WebGL and projected onto ordinary
// HTML buttons if a 3D canvas is unavailable. Distances here are scene units.
import {Quaternion} from 'three/src/math/Quaternion.js';
import {Vector3} from 'three/src/math/Vector3.js';

export const CARD_W=2.12,CARD_H=2.9,CAMERA_Y=4.6,CAMERA_Z=12;
export const rackZoom=(width:number,height:number)=>Math.min(width/11.6,height/4.1);
export const wrapSlot=(v:number,n:number)=>((v+n/2)%n+n)%n-n/2;
export function advanceRack(current:number,target:number,count:number,seconds:number,immediate:boolean){
 const gap=wrapSlot(target-current,count);
 return immediate||Math.abs(gap)<=.001?target:current+gap*(1-Math.exp(-13*seconds));
}
const lean=new Quaternion().setFromAxisAngle(new Vector3(0,0,1),.23);
const cameraRotation=new Quaternion().setFromAxisAngle(new Vector3(1,0,0),-Math.atan2(CAMERA_Y,CAMERA_Z));
const toCamera=cameraRotation.clone().invert(),axis=new Vector3(0,1,0),front=new Vector3(0,.8,1.7);
const smooth=(x:number)=>{const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t)};
export function makeRackSampler(count:number){
 const pos=new Vector3(),rotation=new Quaternion(),yaw=new Quaternion();
 return (i:number,progress:number,width:number)=>{
  const off=wrapSlot(i-progress,count),d=Math.abs(off),angle=.1+Math.max(0,d-1)*.125,pull=1-smooth(d);
  pos.set(Math.sign(off)*(1.37+3.55*Math.sin(angle))*Math.min(d,1),.18,-.35+4*(1-Math.cos(angle))).lerp(front,pull);
  rotation.copy(lean).multiply(yaw.setFromAxisAngle(axis,-Math.sign(off)*(Math.PI/2-angle))).slerp(cameraRotation,pull);
  return {pos,rotation,scale:1+pull*(width<950?.28:.18),visible:d<8.1,active:pull>.5,opacity:smooth((8.1-d)/.9),order:100-Math.round(d*10)};
 };
}
type Pose=ReturnType<ReturnType<typeof makeRackSampler>>;
export function makeFaceProjector(){
 const right=new Vector3(),down=new Vector3(),center=new Vector3();
 return (p:Pose,width:number,height:number,zoom:number)=>{
  // Project the two face axes. Orthographic projection is affine, so this
  // reproduces all four WebGL corners with a CSS matrix, without CSS perspective.
  const k=zoom*p.scale;
  right.set(1,0,0).applyQuaternion(p.rotation).applyQuaternion(toCamera);
  down.set(0,-1,0).applyQuaternion(p.rotation).applyQuaternion(toCamera);
  center.set(0,0,.034*p.scale).applyQuaternion(p.rotation).add(p.pos).applyQuaternion(toCamera);
  const a=right.x*k/100,b=-right.y*k/100,c=down.x*k/100,d=-down.y*k/100;
  const x=width/2+zoom*center.x-(a*CARD_W+c*CARD_H)*50;
  const y=height/2-zoom*center.y-(b*CARD_W+d*CARD_H)*50;
  return `matrix(${a},${b},${c},${d},${x},${y})`;
 };
}
