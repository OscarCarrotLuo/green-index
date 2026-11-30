import type {Lens} from './data';

// Which study areas have a rooftop-solar result worth opening. This list mirrors the published research exports
// (tests/cityResearch.test.ts checks it against every public research.json): `measured` is an accepted citywide coverage
// export (research.json solar status `complete`, or Philadelphia's own citywide map); `preliminary` is a published
// preliminary map (status `preliminary`), shown apart from measured coverage. Every other area has no Solar option at all.
export type SolarState='measured'|'preliminary'|'none';
export const SOLAR_STATES:Readonly<Record<string,Exclude<SolarState,'none'>>>={
 philadelphia:'measured','san-francisco':'measured','dallas-fort-worth':'measured',
 'new-york':'preliminary','los-angeles':'preliminary',chicago:'preliminary',
};
export const solarState=(city:string):SolarState=>SOLAR_STATES[city]??'none';
export const hasSolar=(city:string)=>solarState(city)!=='none';
/** The map lenses a study area offers, in rail order. */
export const cityLenses=(city:string):Lens[]=>hasSolar(city)?['satellite','solar','vegetation']:['satellite','vegetation'];
/** A direct link to a lens the area does not offer opens its vegetation map instead. */
export const shownLens=(city:string,lens:Lens):Lens=>cityLenses(city).includes(lens)?lens:'vegetation';
