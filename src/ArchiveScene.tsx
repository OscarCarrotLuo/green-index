import {useEffect,useMemo,useRef} from 'react';
import {Canvas,useFrame,useThree} from '@react-three/fiber';
import {Environment,Lightformer} from '@react-three/drei';
import * as THREE from 'three';
import {satelliteThumbnail,type City} from './data';
import {rack} from './regions';

import {drawFile} from './archiveFace';
import {CARD_W as WIDTH,CARD_H as HEIGHT,CAMERA_Y,CAMERA_Z,advanceRack,makeRackSampler,rackZoom} from './archiveMotion';
const FILES=rack.length;

type Props={selected:number;dragPosition:number;dragging:boolean;scoreOf:(city:City)=>string;metricLabel?:string;metricUnit?:string;activeHeader?:string;onChoose:(index:number)=>void;onReady:()=>void};

// One physical rack, viewed through one camera. The side files keep a shared
// lean; the chosen file leaves the rack and turns to face the viewer.
function makeOutline(){
  const x=-WIDTH/2,y=-HEIGHT/2,r=.11,w=WIDTH,h=HEIGHT;
  const shape=new THREE.Shape();
  shape.moveTo(x+r,y);shape.lineTo(x+w-r,y);shape.quadraticCurveTo(x+w,y,x+w,y+r);
  shape.lineTo(x+w,y+h-r);shape.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
  shape.lineTo(x+r,y+h);shape.quadraticCurveTo(x,y+h,x,y+h-r);
  shape.lineTo(x,y+r);shape.quadraticCurveTo(x,y,x+r,y);
  return shape;
}

function useFileTextures(scoreOf:(city:City)=>string,metricLabel?:string,metricUnit?:string,activeHeader?:string){
  const invalidate=useThree(s=>s.invalidate);
  const images=useRef<(HTMLImageElement|undefined)[]>([]);
  const textures=useMemo(()=>rack.map(city=>[false,true].map(active=>{
    const texture=new THREE.CanvasTexture(drawFile(city,active,scoreOf(city),undefined,metricLabel,metricUnit,activeHeader));
    texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;return texture;
  })),[]);
  useEffect(()=>{
    let alive=true;
    const redraw=(only?:number)=>{
      if(!alive)return;
      rack.forEach((city,i)=>{if(only!==undefined&&i!==only)return;textures[i].forEach((texture,j)=>{
        drawFile(city,!!j,scoreOf(city),images.current[i],metricLabel,metricUnit,activeHeader,texture.image);texture.needsUpdate=true;
      })});invalidate();
    };
    redraw();document.fonts.ready.then(()=>redraw());
    rack.forEach((city,i)=>{
      if(images.current[i])return;
      const image=new Image();image.crossOrigin='anonymous';image.onload=()=>{if(alive){images.current[i]=image;redraw(i)}};
      image.src=satelliteThumbnail(city);
    });
    return()=>{alive=false};
  },[scoreOf,metricLabel,metricUnit,activeHeader,textures,invalidate]);
  useEffect(()=>()=>textures.flat().forEach(t=>t.dispose()),[textures]);
  return textures;
}

function Rack({selected,dragPosition,dragging,scoreOf,metricLabel,metricUnit,activeHeader,onChoose,onReady}:Props){
  const {camera,size,invalidate,gl}=useThree();
  const files=useRef<(THREE.Group|null)[]>([]),faces=useRef<(THREE.MeshBasicMaterial|null)[]>([]);
  const progress=useRef(selected),reduced=useRef(false);
  const textures=useFileTextures(scoreOf,metricLabel,metricUnit,activeHeader);
  const geometry=useMemo(()=>{
    const shape=makeOutline();
    const body=new THREE.ExtrudeGeometry(shape,{depth:.045,bevelEnabled:true,bevelSize:.007,bevelThickness:.007,bevelSegments:1,steps:1,curveSegments:12});
    body.translate(0,0,-.0225);
    const line=new THREE.BufferGeometry().setFromPoints(shape.getPoints(48).map(p=>new THREE.Vector3(p.x,p.y,.03)));
    return {body,line,face:new THREE.PlaneGeometry(WIDTH,HEIGHT)};
  },[]);
  const sample=useMemo(()=>makeRackSampler(FILES),[]);
  useEffect(()=>{
    const motion=matchMedia('(prefers-reduced-motion: reduce)');
    const update=()=>{reduced.current=motion.matches;invalidate()};update();motion.addEventListener('change',update);
    return()=>motion.removeEventListener('change',update);
  },[invalidate]);
  useEffect(()=>{
    const ortho=camera as THREE.OrthographicCamera;
    ortho.position.set(0,CAMERA_Y,CAMERA_Z);ortho.lookAt(0,0,0);
    ortho.zoom=rackZoom(size.width,size.height);ortho.updateProjectionMatrix();invalidate();
  },[camera,size,invalidate]);
  useEffect(()=>{onReady()},[onReady]);
  useEffect(()=>{invalidate()},[selected,dragPosition,dragging,invalidate]);
  useEffect(()=>()=>{Object.values(geometry).forEach(g=>g.dispose());gl.domElement.style.cursor=''},[geometry,gl]);
  useFrame((_,delta)=>{
    const target=selected-dragPosition;
    progress.current=advanceRack(progress.current,target,FILES,delta,dragging||reduced.current);
    if(progress.current!==target)invalidate();
    files.current.forEach((file,i)=>{
      if(!file)return;
      const p=sample(i,progress.current,size.width);
      file.visible=p.visible;if(!p.visible)return;
      file.position.copy(p.pos);file.quaternion.copy(p.rotation);file.scale.setScalar(p.scale);
      file.renderOrder=p.order;
      const face=faces.current[i];
      if(face){face.map=textures[i][p.active?1:0];face.opacity=p.opacity}
    });
  });
  return <>
    <ambientLight intensity={.8}/><directionalLight position={[-4,8,6]} intensity={2}/>
    <Environment resolution={128} frames={1}>
      <Lightformer form="rect" intensity={3} color="#f3f6fb" position={[-4,4,3]} scale={[4,9,1]} rotation-y={Math.PI/4}/>
      <Lightformer form="rect" intensity={2} position={[5,1,4]} scale={[2,7,1]} rotation-y={-Math.PI/4}/>
    </Environment>
    {Array.from({length:FILES},(_,i)=><group key={i} ref={el=>{files.current[i]=el}} onClick={e=>{e.stopPropagation();if(e.delta<6)onChoose(i)}} onPointerOver={e=>{e.stopPropagation();gl.domElement.style.cursor='pointer'}} onPointerOut={()=>{gl.domElement.style.cursor='grab'}}>
      <mesh geometry={geometry.body}>
        <meshPhysicalMaterial color="#d6dee8" transparent opacity={.1} roughness={.18} metalness={.05} clearcoat={1} clearcoatRoughness={.1} depthWrite={false}/>
      </mesh>
      <mesh geometry={geometry.face} position-z={.034}>
        <meshBasicMaterial ref={el=>{faces.current[i]=el}} map={textures[i][0]} transparent depthWrite={false} side={THREE.DoubleSide} toneMapped={false}/>
      </mesh>
      <lineLoop geometry={geometry.line}><lineBasicMaterial color="#eef3fa" transparent opacity={.44} depthWrite={false}/></lineLoop>
    </group>)}
  </>;
}

export default function ArchiveScene(props:Props){
  return <Canvas orthographic camera={{position:[0,CAMERA_Y,CAMERA_Z],near:.1,far:60,zoom:90}} dpr={[1,1.5]} frameloop="demand" resize={{scroll:false}} gl={{alpha:true,antialias:true,powerPreference:'low-power'}}><Rack {...props}/></Canvas>;
}
