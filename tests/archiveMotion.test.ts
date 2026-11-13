import {test} from 'node:test';
import assert from 'node:assert/strict';
import {OrthographicCamera,Vector3,Quaternion,Matrix4} from 'three';
import {advanceRack,makeRackSampler,makeFaceProjector,rackZoom,CARD_W,CARD_H} from '../src/archiveMotion.ts';

test('fallback face corners match the reference camera through fractional turns and wraparound',()=>{
 const sample=makeRackSampler(20),project=makeFaceProjector();
 for(const [w,h] of [[800,408],[1360,440]]){
  const camera=new OrthographicCamera(-w/2,w/2,h/2,-h/2,.1,60);
  camera.position.set(0,4.6,12);camera.lookAt(0,0,0);camera.zoom=rackZoom(w,h);camera.updateProjectionMatrix();camera.updateMatrixWorld();
  for(const progress of [-.7,0,.4,6.5,19.9])for(const i of [0,1,6,19]){
   const pose=sample(i,progress,w);if(!pose.visible)continue;
   const [a,b,c,d,e,f]=project(pose,w,h,camera.zoom).slice(7,-1).split(',').map(Number);
   const m=new Matrix4().compose(pose.pos,new Quaternion().copy(pose.rotation),new Vector3().setScalar(pose.scale));
   for(const u of [0,1])for(const v of [0,1]){
    const p=new Vector3((u-.5)*CARD_W,(.5-v)*CARD_H,.034).applyMatrix4(m).project(camera);
    assert.ok(Math.abs(a*u*CARD_W*100+c*v*CARD_H*100+e-(1+p.x)*w/2)<1e-6);
    assert.ok(Math.abs(b*u*CARD_W*100+d*v*CARD_H*100+f-(1-p.y)*h/2)<1e-6);
   }
  }
 }
});
test('drag follows directly; release crosses the seam by the short path at the same speed at 60 and 120 Hz',()=>{
 assert.equal(advanceRack(19,.2,20,.016,true),.2);
 function elapsed(hz:number){let p=19;for(let n=0;n<hz/4;n++)p=advanceRack(p,0,20,1/hz,false);return p}
 const p=elapsed(60);assert.ok(p>19.9&&p<20);assert.ok(Math.abs(p-elapsed(120))<1e-10);
 assert.equal(advanceRack(19.9999,0,20,.016,false),0);
});
