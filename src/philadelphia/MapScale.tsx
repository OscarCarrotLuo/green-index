export function Scale({palette,cuts,labels}:{palette:string[];cuts:number[];labels:(value:number)=>string}){
 const n=palette.length;
 return <div className="phl-legend-scale"><div>{palette.map((color,i)=><i key={i} style={{background:color}}/>)}</div>
  <div>{cuts.map((c,i)=><span key={i} style={{left:`${(i+1)/n*100}%`}}>{labels(c)}</span>)}</div></div>;
}
