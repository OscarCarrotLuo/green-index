import {Globe2,Sun,Leaf} from 'lucide-react';
import {lenses,type Lens} from './data';
import {cityLenses} from './solarAvailability';

const icons={satellite:Globe2,solar:Sun,vegetation:Leaf};
export function CityLensNav({city,lens}:{city:string;lens:Lens}){
 return <div className="layer-dock"><nav className="layer-rail glass" aria-label="Map layers">
  {cityLenses(city).map(key=>{const Icon=icons[key];return <a key={key} href={`#/city/${city}/${key}`} aria-current={lens===key?'page':undefined} className={lens===key?'selected':''}><Icon size={18}/><span>{lenses[key].name}</span></a>})}
 </nav></div>;
}
