import type {City} from './data';

/** What a city's card shows when it is chosen: the published score feed's own values (null stays a dash; nothing is estimated). */
export type CardFacts={score:number|null;rank:number|null;of:number;green:number|null;tree:number|null;solar:'measured'|'preliminary'|'none';solarPct:number|null};
const pct=(v:number)=>`${v.toFixed(1)}%`;
/** Rooftop PV shares are small: two decimals below 1%. */
const pvPct=(v:number)=>`${v.toFixed(v<1?2:1)}%`;

/** `scale` sets the canvas size against the 768 × 1050 drawing: 2/3 (512 × 700) for the DOM rack, 1/2 (384 × 525) for WebGL faces, which are shown at most
 *  about 330 CSS px tall at DPR 1.5, so the smaller face loses no visible detail and uploads several times faster. */
export function drawFile(city:City,active:boolean,facts:CardFacts|null,image?:HTMLImageElement,existing?:HTMLCanvasElement,scale=2/3){
  const canvas=existing??document.createElement('canvas');canvas.width=Math.round(768*scale);canvas.height=Math.round(1050*scale);
  const c=canvas.getContext('2d')!;c.scale(scale,scale);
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
  c.fillStyle=active?'#123e27':'#eef2f7';c.font='500 35px Urbanist, sans-serif';c.fillText(`MSA ${city.msaCode}`,62,89);
  // Draw the launch icon in the same stroke vocabulary as the DOM controls.
  c.strokeStyle=c.fillStyle;c.lineWidth=5;c.beginPath();c.moveTo(666,69);c.lineTo(701,69);c.lineTo(701,104);c.moveTo(701,69);c.lineTo(663,107);c.stroke();
  if(image){
    c.save();c.globalAlpha=active?.48:.22;c.filter=active?'grayscale(0.7) contrast(1.1)':'grayscale(1) brightness(1.7)';
    c.drawImage(image,0,170,768,390);c.restore();
  }
  c.save();c.strokeStyle=active?'rgba(219,255,223,.3)':'rgba(240,245,252,.18)';c.lineWidth=2;
  c.beginPath();c.arc(384,355,62,0,Math.PI*2);c.moveTo(384,270);c.lineTo(384,440);c.moveTo(299,355);c.lineTo(469,355);c.stroke();c.restore();
  c.fillStyle=active?'rgba(235,255,231,.72)':'rgba(244,247,252,.24)';c.font='500 118px Urbanist, sans-serif';c.textAlign='right';c.fillText(city.short,708,535);c.textAlign='left';
  c.fillStyle=active?'#f1ffea':'rgba(241,244,249,.8)';let fontSize=70;c.font=`400 ${fontSize}px Urbanist, sans-serif`;while(c.measureText(city.name).width>648&&fontSize>32){fontSize-=2;c.font=`400 ${fontSize}px Urbanist, sans-serif`}c.fillText(city.name,60,active?640:925);
  c.fillStyle=active?'#c6e9bd':'rgba(214,221,231,.65)';c.font='400 41px Urbanist, sans-serif';c.fillText(city.region,62,active?696:985);
  if(!active)return canvas;
  c.strokeStyle='rgba(230,255,232,.24)';c.lineWidth=2;c.beginPath();c.moveTo(62,742);c.lineTo(706,742);c.stroke();
  // The vegetation index and rank, as published (four measures, 25% each, percentiles within the 16 areas).
  c.fillStyle='#d1ecc7';c.font='400 36px Urbanist, sans-serif';c.fillText(facts?.rank!=null?`Vegetation index · rank ${facts.rank} of ${facts.of}`:'Vegetation index',62,796);
  const score=facts?.score!=null?facts.score.toFixed(1):'—';
  c.fillStyle='#efffe8';c.font='400 70px Urbanist, sans-serif';c.fillText(score,62,880);
  const scoreWidth=c.measureText(score).width;c.font='400 38px Urbanist, sans-serif';c.fillStyle='#c6e9bd';c.fillText('/ 100',80+scoreWidth,876);
  // Green cover as one bar: tree canopy, then grass / shrub, of observed land.
  if(facts?.green!=null){
    const w=644,y=906,tree=Math.max(0,Math.min(100,facts.tree??0)),green=Math.max(tree,Math.min(100,facts.green));
    c.fillStyle='rgba(8,38,20,.28)';c.beginPath();c.roundRect(62,y,w,12,6);c.fill();
    c.save();c.beginPath();c.roundRect(62,y,w,12,6);c.clip();
    c.fillStyle='#d9f0a3';c.fillRect(62,y,w*green/100,12);c.fillStyle='#0f4a2a';c.fillRect(62,y,w*tree/100,12);c.restore();
  }
  // Raw measures; a missing value is left out, never shown as zero.
  const parts=[facts?.green!=null?`Green ${pct(facts.green)}`:null,facts?.tree!=null?`Trees ${pct(facts.tree)}`:null,
    facts?.solar==='measured'?(facts.solarPct!=null?`Rooftop PV ${pvPct(facts.solarPct)}`:'Rooftop PV measured'):facts?.solar==='preliminary'?'Solar preliminary':null].filter(Boolean).join('  ·  ');
  if(parts){c.fillStyle='#e3f6dc';let size=34;c.font=`400 ${size}px Urbanist, sans-serif`;while(c.measureText(parts).width>644&&size>24){size-=1;c.font=`400 ${size}px Urbanist, sans-serif`}c.fillText(parts,62,978)}
  return canvas;
}
