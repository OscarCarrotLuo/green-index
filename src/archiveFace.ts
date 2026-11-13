import type {City} from './data';

export function drawFile(city:City,active:boolean,score:string,image?:HTMLImageElement,metricLabel='Green Transition Index',metricUnit='/ 100',activeHeader?:string,existing?:HTMLCanvasElement){
  const canvas=existing??document.createElement('canvas');canvas.width=512;canvas.height=700;
  const c=canvas.getContext('2d')!;c.scale(2/3,2/3);
  c.beginPath();c.roundRect(3,3,762,1044,39);c.clip();
  const glass=c.createLinearGradient(0,0,768,1050);
  if(active){glass.addColorStop(0,'rgba(206,255,221,.76)');glass.addColorStop(.35,'rgba(64,186,100,.72)');glass.addColorStop(1,'rgba(17,75,44,.93)')}
  else{glass.addColorStop(0,'rgba(230,236,243,.42)');glass.addColorStop(.3,'rgba(210,219,230,.15)');glass.addColorStop(.72,'rgba(214,223,233,.10)');glass.addColorStop(1,'rgba(234,240,247,.30)')}
  c.fillStyle=glass;c.fillRect(0,0,768,1050);
  const shine=c.createLinearGradient(0,0,768,380);
  shine.addColorStop(0,'rgba(255,255,255,.28)');shine.addColorStop(.32,'rgba(255,255,255,0)');shine.addColorStop(.72,'rgba(255,255,255,.03)');shine.addColorStop(1,'rgba(255,255,255,.17)');
  c.fillStyle=shine;c.fillRect(0,0,768,1050);
  c.strokeStyle=active?'rgba(228,255,231,.92)':'rgba(246,249,255,.75)';c.lineWidth=4;
  c.beginPath();c.roundRect(6,6,756,1038,37);c.stroke();
  c.strokeStyle=active?'rgba(245,255,248,.22)':'rgba(246,249,255,.22)';c.lineWidth=1.5;c.beginPath();c.roundRect(17,17,734,1016,31);c.stroke();
  c.fillStyle=active?'#123e27':'#eef2f7';c.font='500 35px Urbanist, sans-serif';c.fillText(active&&activeHeader?activeHeader:`MSA ${city.msaCode}`,62,89);
  // Draw the launch icon in the same stroke vocabulary as the DOM controls.
  c.strokeStyle=c.fillStyle;c.lineWidth=5;c.beginPath();c.moveTo(666,69);c.lineTo(701,69);c.lineTo(701,104);c.moveTo(701,69);c.lineTo(663,107);c.stroke();
  if(image){
    c.save();c.globalAlpha=active?.48:.22;c.filter=active?'grayscale(0.7) contrast(1.1)':'grayscale(1) brightness(1.7)';
    c.drawImage(image,0,170,768,390);c.restore();
  }
  c.save();c.strokeStyle=active?'rgba(219,255,223,.3)':'rgba(240,245,252,.18)';c.lineWidth=2;
  c.beginPath();c.arc(384,355,62,0,Math.PI*2);c.moveTo(384,270);c.lineTo(384,440);c.moveTo(299,355);c.lineTo(469,355);c.stroke();c.restore();
  c.fillStyle=active?'rgba(235,255,231,.72)':'rgba(244,247,252,.24)';c.font='500 118px Urbanist, sans-serif';c.textAlign='right';c.fillText(city.short,708,535);c.textAlign='left';
  c.fillStyle=active?'#f1ffea':'rgba(241,244,249,.8)';let fontSize=70;c.font=`400 ${fontSize}px Urbanist, sans-serif`;while(c.measureText(city.name).width>648&&fontSize>32){fontSize-=2;c.font=`400 ${fontSize}px Urbanist, sans-serif`}c.fillText(city.name,60,active?660:925);
  c.fillStyle=active?'#c6e9bd':'rgba(214,221,231,.65)';c.font='400 41px Urbanist, sans-serif';c.fillText(city.region,62,active?718:985);
  if(!active)return canvas;
  c.strokeStyle='rgba(230,255,232,.24)';c.lineWidth=2;c.beginPath();c.moveTo(62,785);c.lineTo(706,785);c.stroke();
  c.fillStyle=active?'#d1ecc7':'#d7e2d9';c.font='400 41px Urbanist, sans-serif';c.fillText(metricLabel,62,845);
  c.fillStyle=active?'#efffe8':'#edf5ee';c.font='400 70px Urbanist, sans-serif';c.fillText(active?score:'—',62,948);
  const scoreWidth=c.measureText(score).width;
  c.font='400 41px Urbanist, sans-serif';c.fillStyle='#c6e9bd';c.fillText(metricUnit,78+scoreWidth,944);
  return canvas;
}
