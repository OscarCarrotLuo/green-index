/** Selected study areas that open from a research export (research.json) once it is published; Philadelphia has its own loader.
 *  A city without research.json keeps its context map, so a new city appears only when its accepted export arrives.
 *  Kept apart so the route check stays out of the research chunk. */
export const RESEARCH_CITIES=['new-york','los-angeles','san-francisco','chicago','dallas-fort-worth','houston','atlanta','washington','miami','boston','detroit','seattle','san-diego','denver','orlando'] as const;
export const isResearchCity=(id:string)=>(RESEARCH_CITIES as readonly string[]).includes(id);
