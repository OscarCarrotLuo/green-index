import {Globe2,Sun,Building2,Leaf} from 'lucide-react';
import {lenses,type Lens} from './data';

const icons={satellite:Globe2,solar:Sun,buildings:Building2,vegetation:Leaf};
export function CityLensNav({city,lens}:{city:string;lens:Lens}){
 return <div className="layer-dock"><nav className="layer-rail glass" aria-label="Map layers">
  {(Object.keys(lenses) as Lens[]).map(key=>{const Icon=icons[key];return <a key={key} href={`#/city/${city}/${key}`} aria-current={lens===key?'page':undefined} className={lens===key?'selected':''}><Icon size={18}/><span>{lenses[key].name}</span></a>})}
 </nav></div>;
}
