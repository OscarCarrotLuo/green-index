// Display text: published records join parts with " · "; the site shows plain commas instead.
/** "2018 · 12 held-out sites" → "2018, 12 held-out sites". Empty input stays empty. */
export const undot=(s:string|null|undefined,sep=', ')=>s?s.replace(/\s*·\s*/g,sep):'';
